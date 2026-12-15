/* 右下角「近期评论」飘窗
 * 数据源：Artalk 站点级最新评论接口 /api/v2/stats/latest_comments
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

  var config = {
    server: (root.getAttribute('data-server') || '').replace(/\/+$/, ''),
    site: root.getAttribute('data-site') || '',
    limit: parseInt(root.getAttribute('data-limit'), 10) || 6,
    fetchLimit: parseInt(root.getAttribute('data-fetch-limit'), 10) || 20,
    duration: parseFloat(root.getAttribute('data-duration')) || 46,
    avatar: root.getAttribute('data-avatar') || 'https://cravatar.cn/avatar/{hash}?d=mp&s=64',
    exclude: (root.getAttribute('data-exclude') || '')
      .split('|')
      .map(function(name) { return name.trim().toLowerCase(); })
      .filter(Boolean),
    excludeIds: (root.getAttribute('data-exclude-ids') || '')
      .split('|')
      .map(function(id) { return parseInt(id, 10); })
      .filter(function(id) { return !isNaN(id); })
  };

  if (!config.server) return;

  /* 文章页评论区缺席时，页脚链接回退到留言板 */
  (function() {
    var write = root.querySelector('[data-role="write"]');
    if (!write || write.getAttribute('href') !== '#comments') return;
    if (document.getElementById('comments')) return;
    write.setAttribute('href', root.getAttribute('data-fallback-link') || '/about/');
    var label = write.querySelector('span');
    if (label) label.textContent = root.getAttribute('data-fallback-text') || '去留言板';
  })();

  var STORAGE_CLOSED = 'stellar-comment-dock-closed';
  var CACHE_KEY = 'stellar-comment-dock-v2-' + config.limit + '-' + config.fetchLimit;
  var CACHE_TTL = 5 * 60 * 1000;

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

  // 窄屏默认收成圆钮，点开再看，避免整块遮挡正文
  var narrowQuery = window.matchMedia('(max-width: 1180px)');
  if (narrowQuery.matches) root.classList.add('is-closed');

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
    return (time.getMonth() + 1) + '/' + time.getDate();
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

  function normalize(comment) {
    return {
      id: comment.id,
      uid: Number(comment.user_id),
      nick: (comment.nick || '匿名').trim(),
      content: plainText(comment.content_marked || comment.content),
      date: comment.date,
      hash: comment.email_encrypted || '',
      url: (comment.page_url || '') + '#atk-comment-' + comment.id
    };
  }

  function collect() {
    var query = [
      'site_name=' + encodeURIComponent(config.site),
      'limit=' + config.fetchLimit
    ].join('&');

    return fetchJSON(config.server + '/api/v2/stats/latest_comments?' + query).then(function(json) {
      var list = (json && json.data) || [];
      var items = [];

      list.forEach(function(comment) {
        if (!comment || comment.visible === false || comment.is_pending) return;
        var item = normalize(comment);
        if (!item.content) return;
        if (config.excludeIds.indexOf(item.uid) !== -1) return;
        if (config.exclude.indexOf(item.nick.toLowerCase()) !== -1) return;
        items.push(item);
      });

      items.sort(function(a, b) {
        return String(b.date).localeCompare(String(a.date));
      });
      return items.slice(0, config.limit);
    });
  }

  /* ---------- 渲染 ---------- */
  function avatarSrc(item) {
    if (!item.hash) return '';
    return config.avatar.indexOf('{hash}') !== -1
      ? config.avatar.replace('{hash}', encodeURIComponent(item.hash))
      : config.avatar.replace(/\/+$/, '') + '/' + encodeURIComponent(item.hash) + '?d=mp&s=64';
  }

  function avatarHTML(item) {
    var initial = escapeHTML(item.nick.slice(0, 1));
    var src = avatarSrc(item);
    if (!src) return '<span class="comment-dock__avatar">' + initial + '</span>';
    return '<img class="comment-dock__avatar" data-initial="' + initial + '" src="' + escapeHTML(src) +
      '" alt="" width="26" height="26" loading="eager" decoding="async" fetchpriority="high"' +
      ' referrerpolicy="no-referrer">';
  }

  // 数据到手就先把头像请求全部发出去，不依赖面板是否展开、是否进入首帧绘制
  function preloadAvatars(items) {
    items.forEach(function(item) {
      var src = avatarSrc(item);
      if (!src) return;
      var probe = new Image();
      probe.decoding = 'async';
      probe.src = src;
    });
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

  function isInternal(url) {
    try {
      return new URL(url, location.href).origin === location.origin;
    } catch (e) {
      return false;
    }
  }

  function itemHTML(item) {
    var manual = !isInternal(item.url);
    return '<li class="comment-dock__item"><a class="comment-dock__link" href="' +
      escapeHTML(item.url) + '"' + (manual ? ' target="_blank" rel="noopener"' : '') + '>' +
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
    emptyEl.hidden = true;
    emptyEl.classList.remove('is-retry');

    if (!items.length) {
      emptyEl.hidden = false;
      countEl.textContent = '';
      root.classList.add('is-ready');
      return;
    }

    preloadAvatars(items);
    var html = items.map(itemHTML).join('');
    listEl.innerHTML = html + html; // 复制一份实现无缝纵向滚动
    bindAvatarFallback();

    var seconds = Math.max(24, Math.round(items.length * 4));
    listEl.style.setProperty('--dock-duration', seconds + 's');

    countEl.textContent = items.length + ' 条';
    badgeEl.textContent = String(items.length);
    sourceEl.textContent = 'Artalk · ' + relativeTime(items[0].date) + '更新';
    root.classList.add('is-ready');
  }

  /* ---------- 动效节流：页面隐藏或组件移出视口时暂停 ---------- */
  function setPaused(paused) {
    root.classList.toggle('is-paused', paused);
  }

  document.addEventListener('visibilitychange', function() {
    setPaused(document.hidden);
  });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        setPaused(!entry.isIntersecting || document.hidden);
      });
    }, { threshold: 0 }).observe(root);
  }

  /* ---------- 启动 ---------- */
  var retried = false;

  function showError() {
    emptyEl.hidden = false;
    emptyEl.textContent = '评论加载失败，点此重试';
    emptyEl.classList.add('is-retry');
    countEl.textContent = '';
    root.classList.add('is-ready');
  }

  function load() {
    collect()
      .then(function(items) {
        if (items.length) writeCache(items);
        render(items);
      })
      .catch(function() {
        // 先给出可点击的失败态，再在后台静默重试一次
        showError();
        if (!retried) {
          retried = true;
          setTimeout(load, 30000);
        }
      });
  }

  emptyEl.addEventListener('click', function() {
    if (!emptyEl.classList.contains('is-retry')) return;
    retried = false;
    load();
  });

  var cached = readCache();
  if (cached && cached.length) {
    render(cached);
  } else {
    if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 2500 });
    else setTimeout(load, 1200);
  }
})();