/* 右下角「近期评论」飘窗
 * 数据源：站点 /atom.xml（取最近文章）+ Artalk 公开接口 /api/v2/comments
 * 用法：由 layout/_partial/widgets/comment-dock.ejs 输出容器，配置见 comments.dock
 */
(function() {
  'use strict';

  var root = document.getElementById('comment-dock');
  if (!root) return;

  var listEl = root.querySelector('[data-role="list"]');
  var countEl = root.querySelector('[data-role="count"]');
  var badgeEl = root.querySelector('[data-role="badge"]');
  var emptyEl = root.querySelector('[data-role="empty"]');
  var sourceEl = root.querySelector('[data-role="source"]');
  var writeEl = root.querySelector('[data-role="write"]');

  var config = {
    server: (root.getAttribute('data-server') || '').replace(/\/+$/, ''),
    site: root.getAttribute('data-site') || '',
    limit: parseInt(root.getAttribute('data-limit'), 10) || 12,
    posts: parseInt(root.getAttribute('data-posts'), 10) || 8,
    duration: parseFloat(root.getAttribute('data-duration')) || 46,
    exclude: (root.getAttribute('data-exclude') || '')
      .split('|')
      .map(function(name) { return name.trim().toLowerCase(); })
      .filter(Boolean)
  };

  if (!config.server) return;

  var STORAGE_CLOSED = 'stellar-comment-dock-closed';
  var CACHE_KEY = 'stellar-comment-dock-v1-' + config.posts + '-' + config.limit;
  var CACHE_TTL = 5 * 60 * 1000;
  var AVATAR_BASE = 'https://cravatar.cn/avatar/';

  /* ---------- 状态：收起 / 展开 ---------- */
  function setClosed(closed) {
    root.classList.toggle('is-closed', closed);
    try {
      if (closed) localStorage.setItem(STORAGE_CLOSED, '1');
      else localStorage.removeItem(STORAGE_CLOSED);
    } catch (e) {}
  }

  try {
    if (localStorage.getItem(STORAGE_CLOSED) === '1') root.classList.add('is-closed');
  } catch (e) {}

  root.addEventListener('click', function(event) {
    var action = event.target.closest('[data-action]');
    if (!action) return;
    if (action.getAttribute('data-action') === 'close') setClosed(true);
    if (action.getAttribute('data-action') === 'open') setClosed(false);
  });

  /* ---------- 工具 ---------- */
  function escapeHTML(value) {
    return String(value).replace(/[&<>"]/g, function(char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char];
    });
  }

  function relativeTime(dateString) {
    var time = new Date(String(dateString || '').replace(' ', 'T'));
    if (isNaN(time.getTime())) return '';
    var diff = (Date.now() - time.getTime()) / 1000;
    if (diff < 60) return '刚刚';
    if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
    if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
    if (diff < 86400 * 30) return Math.floor(diff / 86400) + ' 天前';
    var month = String(time.getMonth() + 1);
    var day = String(time.getDate());
    return month + '/' + day;
  }

  function plainText(html) {
    var box = document.createElement('div');
    box.innerHTML = String(html || '');
    return (box.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function fetchJSON(url) {
    return fetch(url, { credentials: 'omit' }).then(function(response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    });
  }

  /* ---------- 拉数据 ---------- */
  function readCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || Date.now() - parsed.time > CACHE_TTL) return null;
      return parsed.items;
    } catch (e) {
      return null;
    }
  }

  function writeCache(items) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), items: items }));
    } catch (e) {}
  }

  function recentPostPaths() {
    return fetch('/atom.xml', { credentials: 'omit' })
      .then(function(response) { return response.text(); })
      .then(function(text) {
        var doc = new DOMParser().parseFromString(text, 'application/xml');
        var entries = Array.prototype.slice.call(doc.querySelectorAll('entry'));
        var paths = [];
        entries.forEach(function(entry) {
          var link = entry.querySelector('link[rel="alternate"]') || entry.querySelector('link');
          var href = link && link.getAttribute('href');
          if (!href) return;
          var path;
          try {
            path = new URL(href, location.origin).pathname;
          } catch (e) {
            return;
          }
          if (paths.indexOf(path) === -1) paths.push(path);
        });
        return paths.slice(0, config.posts);
      });
  }

  function commentsOfPage(path) {
    var query = [
      'site_name=' + encodeURIComponent(config.site),
      'page_key=' + encodeURIComponent(path),
      'limit=20',
      'sort_by=created_at',
      'sort_dir=desc'
    ].join('&');
    return fetchJSON(config.server + '/api/v2/comments?' + query)
      .then(function(data) { return data && data.comments ? data.comments : []; })
      .catch(function() { return []; });
  }

  function normalize(comment) {
    var nick = (comment.nick || '匿名').trim();
    return {
      id: comment.id,
      nick: nick,
      content: plainText(comment.content_marked || comment.content),
      date: comment.date,
      hash: comment.email_encrypted || '',
      url: (comment.page_url || '') + '#atk-comment-' + comment.id
    };
  }

  function collect() {
    return recentPostPaths()
      .then(function(paths) {
        return Promise.all(paths.map(commentsOfPage));
      })
      .then(function(groups) {
        var seen = {};
        var items = [];
        groups.forEach(function(group) {
          group.forEach(function(comment) {
            if (!comment || comment.visible === false || comment.is_pending) return;
            var item = normalize(comment);
            if (!item.content) return;
            if (config.exclude.indexOf(item.nick.toLowerCase()) !== -1) return;
            if (seen[item.id]) return;
            seen[item.id] = true;
            items.push(item);
          });
        });
        items.sort(function(a, b) {
          return String(b.date).localeCompare(String(a.date));
        });
        return items.slice(0, config.limit);
      });
  }

  /* ---------- 渲染 ---------- */
  function avatarHTML(item) {
    var initial = escapeHTML(item.nick.slice(0, 1));
    if (!item.hash) return '<span class="comment-dock__avatar">' + initial + '</span>';
    return '<img class="comment-dock__avatar" data-initial="' + initial + '" src="' + AVATAR_BASE +
      escapeHTML(item.hash) + '?d=mp&s=64" alt="" width="26" height="26" loading="lazy" referrerpolicy="no-referrer">';
  }

  // 头像加载失败时退回昵称首字
  function bindAvatarFallback() {
    Array.prototype.forEach.call(listEl.querySelectorAll('img.comment-dock__avatar'), function(img) {
      img.addEventListener('error', function() {
        var span = document.createElement('span');
        span.className = 'comment-dock__avatar';
        span.textContent = img.getAttribute('data-initial') || '匿';
        img.replaceWith(span);
      }, { once: true });
    });
  }

  function itemHTML(item) {
    return '<li class="comment-dock__item"><a class="comment-dock__link" href="' +
      escapeHTML(item.url) + '" target="_blank" rel="noopener">' +
      avatarHTML(item) +
      '<span class="comment-dock__main">' +
      '<span class="comment-dock__meta">' +
      '<span class="comment-dock__nick">' + escapeHTML(item.nick) + '</span>' +
      '<span class="comment-dock__time">' + escapeHTML(relativeTime(item.date)) + '</span>' +
      '</span>' +
      '<span class="comment-dock__text">' + escapeHTML(item.content) + '</span>' +
      '</span></a></li>';
  }

  function render(items) {
    if (!items.length) {
      emptyEl.hidden = false;
      countEl.textContent = '';
      root.classList.add('is-ready');
      return;
    }

    var html = items.map(itemHTML).join('');
    listEl.innerHTML = html + html; // 复制一份实现无缝纵向滚动
    bindAvatarFallback();

    var seconds = Math.max(24, Math.round(items.length * 3.6));
    listEl.style.setProperty('--dock-duration', seconds + 's');

    countEl.textContent = items.length + ' 条';
    badgeEl.textContent = String(items.length);
    sourceEl.textContent = 'Artalk · ' + relativeTime(items[0].date) + '更新';
    if (!document.getElementById('comments')) writeEl.hidden = true;
    root.classList.add('is-ready');
  }

  /* ---------- 启动 ---------- */
  var cached = readCache();
  if (cached && cached.length) {
    render(cached);
  } else {
    var start = function() {
      collect()
        .then(function(items) {
          if (items.length) writeCache(items);
          render(items);
        })
        .catch(function() {
          root.parentNode && root.parentNode.removeChild(root);
        });
    };
    if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 2500 });
    else setTimeout(start, 1200);
  }
})();