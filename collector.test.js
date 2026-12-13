const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => readFileSync('extension/' + file,'utf8');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const card = (id, title) => '<h2 class="ContentItem-title"><div><a href="//www.zhihu.com/question/1/answer/'+id+'">'+title+'</a></div></h2>';

test('popup, worker and feed across start, scroll, refresh, stop and clear', async () => {
  let worker, content, removed, changed = () => {};
  function area() {
    let data = {};
    return {
      async get(keys) {
        if (!keys) return {...data};
        return Object.fromEntries([keys].flat().filter(k => k in data).map(k=>[k,data[k]]));
      },
      async set(obj) { Object.assign(data,obj); changed(); },
      async clear() { data = {}; changed(); }
    };
  }
  const getURL = path => 'chrome-extension://mock/' + path;
  const storage = {local:area(),session:area(),onChanged:{addListener(fn){changed=fn}}};
  const tabs = {
    query: async () => [{id:1}],
    onRemoved:{addListener(fn){removed=fn}},
    sendMessage:(id,msg)=>new Promise(resolve=>content(msg,{},resolve))
  };
  const runtime = sender => ({
    id:'mock', getURL,
    onMessage:{addListener(fn){content=fn}},
    sendMessage:msg=>new Promise(resolve=>worker(msg,sender,resolve))
  });
  vm.runInNewContext(read('worker.js'), {console,crypto,chrome:{
    storage,tabs,action:{setBadgeText(){},setBadgeBackgroundColor(){}},
    runtime:{getURL,onMessage:{addListener(fn){worker=fn}}}
  }});
  function load() {
    const {window:w} = new JSDOM('<aside>'+card(9,'侧栏')+'</aside><main class="Topstory-recommend">'+card(1,'问题')+'</main>',{url:'https://www.zhihu.com/',runScripts:'outside-only'});
    w.chrome = {runtime:runtime({tab:{id:1}})};
    w.eval(read('content.js'));
    return w;
  }
  let feed = load();
  const {window:p} = new JSDOM(read('popup.html'),{url:getURL('popup.html').replace('chrome-extension://','https://'),runScripts:'outside-only'});
  p.chrome={storage,tabs,runtime:runtime({url:getURL('popup.html')})};
  p.confirm=()=>true;
  p.eval(read('csv.js')+'\n'+read('popup.js'));
  const el=id=>p.document.getElementById(id);
  await wait(20);
  assert.equal(el('count').textContent,'0');
  Object.defineProperty(feed.document,'hidden',{value:false});
  const steps = [];
  feed.scrollBy = ({top}) => { steps.push(top); feed.scrollY += top };
  assert.equal(el('speed').value,'720');
  el('scroll').click();
  await wait(80);
  assert.equal(el('scroll').textContent,'停止滚动');
  assert.equal(steps[0],36);
  el('speed').value='1500';
  el('speed').dispatchEvent(new p.Event('input'));
  await wait(100);
  assert.equal(steps.at(-1),75);
  assert.equal(p.localStorage.getItem('scrollSpeed'),'1500');
  el('speed').value='0';
  el('speed').dispatchEvent(new p.Event('input'));
  assert.equal(el('speedError').hidden,false);
  assert.equal(p.localStorage.getItem('scrollSpeed'),'1500');
  assert.equal(el('count').textContent,'0');
  el('toggle').click();
  await wait(20);
  assert.equal(el('count').textContent,'1');
  el('scroll').click();
  const position = feed.scrollY;
  await wait(100);
  assert.equal(feed.scrollY,position);
  assert.equal(el('scroll').textContent,'自动滚动');
  feed.document.querySelector('main').insertAdjacentHTML('beforeend',card('1?utm=5','重复')+card(2,'问题')+'<h2 class="ContentItem-title"><span><a href="//zhuanlan.zhihu.com/p/12">专栏</a></span></h2>');
  await wait(200);
  assert.equal(el('count').textContent,'3');
  const key = 'https://www.zhihu.com/question/1/answer/1';
  const original = (await storage.local.get(key))[key];
  delete original.metrics; // Simulate a saved v1.0 row.
  const main = feed.document.querySelector('main');
  main.firstChild.outerHTML = '<div class="TopstoryItem">' + card('1?src=new','问题') + '</div>';
  main.firstChild.insertAdjacentHTML('beforeend', `
    <div class="ContentItem-actions">
      <button aria-label="赞同 134">​赞同 134</button><button aria-label="反对"></button>
      <button>​23 条评论</button><button aria-label="收藏">​196 </button>
      <button aria-label="喜欢">​7 </button><button>分享</button>
    </div>`);
  await wait(200);
  const saved = (await storage.local.get(key))[key];
  assert.equal(saved.href, key);
  assert.equal(saved.time, original.time);
  assert.equal(el('count').textContent,'3');
  const csv = vm.runInNewContext(read('csv.js')+';makeCsv');
  assert.ok(csv([saved]).endsWith(',134,23,196,7\r\n'));
  assert.match(p.document.querySelector('ol').textContent,/收藏 196/);
  main.querySelector('.ContentItem-actions').innerHTML = `
    <button>赞同 1.2 万</button><button>添加评论</button><button aria-label="喜欢">喜欢</button>`;
  await wait(200);
  assert.ok(csv([(await storage.local.get(key))[key]]).endsWith(',12000,0,196,0\r\n'));
  feed.close();
  feed=load();
  feed.document.querySelector('main').insertAdjacentHTML('beforeend',card(3,'新增'));
  await wait(30);
  assert.equal(el('count').textContent,'4');
  feed.history.pushState({},'', '/hot');
  feed.document.querySelector('main').insertAdjacentHTML('beforeend',card(4,'热榜'));
  await wait(150);
  assert.equal(el('count').textContent,'4');
  el('toggle').click();
  await wait(30);
  feed.history.back();
  await wait(20);
  feed.document.querySelector('main').insertAdjacentHTML('beforeend',card(5,'停止后'));
  await wait(180);
  assert.equal(el('count').textContent,'4');
  assert.equal(el('save').disabled,false);
  el('clear').click();
  await wait(20);
  assert.equal(el('count').textContent,'0');
  el('toggle').click();
  await wait(20);
  removed(1);
  await wait(20);
  assert.equal(el('status').textContent,'已停止');
  feed.close(); p.close();
});

test('CSV preserves Chinese, commas, quotes and escapes formulas',()=>{
  const csv=vm.runInNewContext(read('csv.js')+';makeCsv');
  assert.equal(csv([{title:'=中文,"测试"',href:'https://www.zhihu.com/'}]),
    '\ufeff标题,链接,赞同数,评论数,收藏数,喜欢数\r\n"\'=中文,""测试""","https://www.zhihu.com/",,,,\r\n');
});

test('page scroll loop survives popup disconnect, waits at bottom and respects stop',async()=>{
  const {window:w}=new JSDOM('<main class="Topstory-recommend"></main>',{
    url:'https://www.zhihu.com/',runScripts:'outside-only',pretendToBeVisual:true
  });
  let receive,limit=12;
  w.chrome={runtime:{id:'mock',onMessage:{addListener(fn){receive=fn}},sendMessage:async()=>null}};
  w.scrollBy=({top})=>{w.scrollY=Math.min(limit,w.scrollY+top)};
  w.eval(read('content.js'));
  const send=msg=>new Promise(resolve=>receive(msg,{},resolve));
  try {
    assert.equal(await send({type:'scroll',enabled:true}),true);
    await wait(120);
    assert.equal(w.scrollY,12);
    limit=1000;
    await wait(600);
    assert.ok(w.scrollY>12);
    assert.equal((await send({type:'pageState'})).scrolling,true);
    w.history.pushState({},'','/hot');
    const at=w.scrollY;
    await wait(100);
    assert.equal(w.scrollY,at);
    assert.equal(await send({type:'scroll',enabled:false}),false);
    w.history.pushState({},'','/');
    await wait(550);
    assert.equal(w.scrollY,at);
    assert.equal((await send({type:'pageState'})).scrolling,false);
  } finally {w.close()}
});
