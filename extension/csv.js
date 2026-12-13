function makeCsv(rows) {
  function quote(value) {
    if (/^[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  }
  return '\ufeff标题,链接,赞同数,评论数,收藏数,喜欢数\r\n' + rows.map(({ title, href, metrics = {} }) =>
    [quote(title), quote(href), metrics.votes, metrics.comments, metrics.favorites, metrics.likes].join(',') + '\r\n'
  ).join('');
}
