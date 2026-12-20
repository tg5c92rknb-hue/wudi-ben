/* app.js - 主逻辑：视图路由、渲染、事件处理、本地存储联动 */

(function () {
  'use strict';

  var D = window.MBData;
  var C = window.MBCharts;

  var state = D.load();
  var filters = { subject: '', knowledge: '', reason: '' };
  var pendingImage = '';   // 录入表单暂存的图片 base64
  var toastTimer = null;

  var NAV = [
    { id: 'dashboard', label: '首页概览' },
    { id: 'entry', label: '录入错题' },
    { id: 'list', label: '错题本' },
    { id: 'redo', label: '错题重做' },
    { id: 'analysis', label: '薄弱点分析' },
    { id: 'report', label: '报告导出' },
    { id: 'ai', label: 'AI 设置' },
    { id: 'role', label: '角色切换' }
  ];

  function $(s, root) { return (root || document).querySelector(s); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function persist() { D.save(state); }
  function rights() { return D.ROLES[state.role]; }

  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function check(action) {
    if (rights()['can' + action]) return true;
    toast('当前「' + state.role + '」视角没有此操作权限，请切换到学生视角');
    return false;
  }

  /* ---------- 路由 ---------- */
  function switchView(id) {
    state.view = id;
    document.querySelectorAll('.nav button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === id);
    });
    document.querySelectorAll('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + id);
    });
    render();
    window.scrollTo(0, 0);
  }

  function renderNav() {
    $('#nav').innerHTML = NAV.map(function (n) {
      return '<button data-view="' + n.id + '" class="' + (n.id === state.view ? 'active' : '') + '">' + n.label + '</button>';
    }).join('');
  }

  function renderRoleBadge() {
    $('#roleBadge').textContent = '当前：' + state.role;
  }

  function render() {
    renderRoleBadge();
    var v = state.view || 'dashboard';
    if (v === 'dashboard') renderDashboard();
    else if (v === 'entry') renderEntry();
    else if (v === 'list') renderList();
    else if (v === 'redo') renderRedo();
    else if (v === 'analysis') renderAnalysis();
    else if (v === 'report') renderReport();
    else if (v === 'ai') renderAISettings();
    else if (v === 'role') renderRole();
  }

  /* ---------- 工具 ---------- */
  function countBy(list, key) {
    var m = {};
    list.forEach(function (x) { m[x[key]] = (m[x[key]] || 0) + 1; });
    return m;
  }
  function toPairs(map) {
    return Object.keys(map).map(function (k) { return { label: k, value: map[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
  }
  function opts(list, selected) {
    return '<option value="">全部</option>' + list.map(function (x) {
      return '<option value="' + esc(x) + '"' + (x === selected ? ' selected' : '') + '>' + esc(x) + '</option>';
    }).join('');
  }
  function filtered() {
    return state.mistakes.filter(function (m) {
      return (!filters.subject || m.subject === filters.subject) &&
             (!filters.knowledge || m.knowledge === filters.knowledge) &&
             (!filters.reason || m.reason === filters.reason);
    }).sort(function (a, b) { return b.date.localeCompare(a.date); });
  }

  /* ---------- V1 首页概览 ---------- */
  function renderDashboard() {
    var ms = state.mistakes;
    var mastered = ms.filter(function (m) { return m.status === '已掌握'; }).length;
    var pending = ms.length - mastered;
    var reasonPairs = toPairs(countBy(ms, 'reason'));
    var knowPairs = toPairs(countBy(ms, 'knowledge')).slice(0, 3);
    var recent = ms.slice().sort(function (a, b) { return b.date.localeCompare(a.date); }).slice(0, 4);
    var weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);

    $('#view-dashboard').innerHTML =
      '<div class="stats">' +
        '<div class="stat a"><div class="label">错题总数</div><div class="value">' + ms.length + '</div></div>' +
        '<div class="stat b"><div class="label">已掌握</div><div class="value">' + mastered + '</div></div>' +
        '<div class="stat c"><div class="label">待巩固</div><div class="value">' + pending + '</div></div>' +
        '<div class="stat d"><div class="label">错误类型数</div><div class="value">' + reasonPairs.length + '</div></div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h2>薄弱知识点 Top 3</h2><p class="card-sub">错题最多的知识点，优先复习</p><div id="dashKnow"></div></div>' +
        '<div class="card"><h2>最近录入</h2>' +
          (recent.length ? recent.map(function (m) {
            return '<div style="padding:8px 0;border-bottom:1px dashed var(--line)">' +
              '<span class="badge subject">' + esc(m.subject) + '</span> ' +
              '<span class="badge knowledge">' + esc(m.knowledge) + '</span>' +
              '<div style="margin-top:4px">' + esc(m.question) + '</div></div>';
          }).join('') : '<div class="empty">还没有错题</div>') +
        '</div>' +
      '</div>' +
      '<div class="card"><h2>快捷开始</h2><div class="quick">' +
        '<button data-action="go-entry"><strong>上传错题图片</strong><span>学生只传图，AI 自动读题解题标知识点</span></button>' +
        '<button data-action="go-redo"><strong>开始错题重做</strong><span>' + pending + ' 道待巩固，先遮住答案自测</span></button>' +
        '<button data-action="go-analysis"><strong>看看薄弱点</strong><span>图表定位最该补的知识块</span></button>' +
        '<button data-view="ai"><strong>AI 设置</strong><span>填入大模型接口，开启自动分析</span></button>' +
      '</div></div>';

    C.bar($('#dashKnow'), knowPairs, { labelW: 140, single: true, singleColor: '#E5534B' });
  }

  /* ---------- V2 录入错题（上传即分析） ---------- */
  function aiStatusHtml() {
    var cfg = D.loadAI();
    if (cfg.enabled && cfg.endpoint && cfg.apiKey && cfg.model) {
      return '<div class="notice ok">AI 自动分析已开启（模型：' + esc(cfg.model) + '）。上传图片后会自动读题、解题、标知识点。</div>';
    }
    return '<div class="notice warn">AI 自动分析未配置。当前为手动录入模式。如需"只传图、AI 全自动"，请先到「AI 设置」填写接口信息。</div>';
  }

  function renderEntry() {
    if (!rights().canAdd) {
      $('#view-entry').innerHTML = '<div class="card"><div class="notice">当前「' + state.role + '」视角为只读，请切换到学生视角录入错题。</div></div>';
      return;
    }
    var cfg = D.loadAI();
    var aiOn = cfg.enabled && cfg.endpoint && cfg.apiKey && cfg.model;

    $('#view-entry').innerHTML =
      '<div class="card"><h2>录入一道错题</h2><p class="card-sub">学生只需上传错题图片，其余交给 AI 自动完成</p>' + aiStatusHtml() +
        '<div class="upload-zone" id="uploadZone">' +
          '<input type="file" accept="image/*" id="imgInput" class="file-hidden">' +
          '<div class="upload-inner" id="uploadInner">' +
            '<div class="upload-icon">＋</div>' +
            '<div class="upload-title">点击上传错题图片</div>' +
            '<div class="upload-hint">拍照或截图均可 · 图片只保留在本机</div>' +
          '</div>' +
        '</div>' +
        '<div id="analysisStatus" class="analysis-status" hidden></div>' +
        '<div id="imgPreview"></div>' +
      '</div>' +
      '<div class="card" id="confirmCard" hidden>' +
        '<h2>确认分析结果</h2><p class="card-sub">AI 已自动填写，请核对无误后保存；可直接修改</p>' +
        '<form id="entryForm" autocomplete="off">' +
          '<div class="field"><label>题目内容 *</label><textarea name="question" placeholder="题目文字" required></textarea></div>' +
          '<div class="form-grid">' +
            '<div class="field"><label>我的答案</label><input name="myAnswer" placeholder="学生当时的答案"></div>' +
            '<div class="field"><label>正确答案 *</label><input name="correctAnswer" placeholder="正确答案" required></div>' +
            '<div class="field"><label>学科</label><select name="subject">' + D.SUBJECTS.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label>知识点标签</label><input name="knowledge" placeholder="AI 推荐的知识点" list="knowList"><datalist id="knowList">' + allKnowledgeOptions() + '</datalist></div>' +
            '<div class="field"><label>错误原因</label><select name="reason">' + D.REASONS.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label>来源</label><select name="source">' + D.SOURCES.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
            '<div class="field"><label>日期</label><input type="date" name="date" value="' + D.today() + '"></div>' +
          '</div>' +
          '<div style="margin-top:8px"><button type="submit" class="btn primary">保存到错题本</button> ' +
          '<button type="button" class="btn ghost" data-action="clear-entry">取消</button></div>' +
        '</form>' +
      '</div>' +
      '<div class="card manual-toggle">' +
        '<button class="btn ghost" data-action="toggle-manual" id="manualToggleBtn">手动录入（不用 AI）</button>' +
        '<div id="manualBox" hidden></div>' +
      '</div>';

    // 上传图片
    $('#imgInput').addEventListener('change', function (e) {
      var file = e.target.files[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) { toast('图片过大，请选择 8MB 以内的图片'); return; }
      var reader = new FileReader();
      reader.onload = function (ev) {
        pendingImage = ev.target.result;
        $('#imgPreview').innerHTML = previewHtml(pendingImage);
        if (aiOn) runAnalysis(pendingImage);
        else {
          $('#confirmCard').hidden = false;
          fillForm($('#entryForm'), { knowledge: '', date: D.today() });
          toast('已上传，请手动填写信息');
        }
      };
      reader.readAsDataURL(file);
    });

    // 手动录入折叠区（懒加载表单，避免与确认表单 id 冲突）
    $('#manualToggleBtn').addEventListener('click', function () {
      var box = $('#manualBox');
      if (box.hidden) { renderManualBox(box); box.hidden = false; }
      else { box.hidden = true; }
    });

    bindEntrySubmit($('#entryForm'));
  }

  function allKnowledgeOptions() {
    var out = [];
    Object.keys(D.KNOWLEDGE).forEach(function (k) { out = out.concat(D.KNOWLEDGE[k]); });
    return out.map(function (x) { return '<option value="' + esc(x) + '"></option>'; }).join('');
  }

  function runAnalysis(dataUrl) {
    var status = $('#analysisStatus');
    status.hidden = false;
    status.className = 'analysis-status loading';
    status.textContent = 'AI 正在识别题目、解题并标注知识点，请稍候…';
    $('#confirmCard').hidden = true;
    window.MBAI.analyze(dataUrl, D.loadAI()).then(function (item) {
      item.image = dataUrl;
      $('#confirmCard').hidden = false;
      fillForm($('#entryForm'), item);
      status.className = 'analysis-status done';
      status.textContent = '分析完成：' + item.subject + ' · ' + item.knowledge + ' · ' + item.reason;
      toast('AI 分析完成，请核对');
    }).catch(function (err) {
      status.className = 'analysis-status error';
      status.textContent = 'AI 分析失败：' + err.message + '。你仍可手动填写下方信息。';
      $('#confirmCard').hidden = false;
      fillForm($('#entryForm'), { knowledge: '', date: D.today() });
    });
  }

  function fillForm(form, item) {
    if (!form) return;
    var f = form.elements;
    if (f.question) f.question.value = item.question || '';
    if (f.myAnswer) f.myAnswer.value = item.myAnswer || '';
    if (f.correctAnswer) f.correctAnswer.value = item.correctAnswer || '';
    if (f.subject) f.subject.value = item.subject || '数学';
    if (f.knowledge) f.knowledge.value = item.knowledge || '';
    if (f.reason) f.reason.value = item.reason || '概念不清';
    if (f.source) f.source.value = item.source || '作业';
    if (f.date) f.date.value = item.date || D.today();
  }

  function bindEntrySubmit(form) {
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target.elements;
      var item = {
        id: D.uid(),
        question: f.question.value.trim(),
        myAnswer: f.myAnswer.value.trim(),
        correctAnswer: f.correctAnswer.value.trim(),
        subject: f.subject.value,
        knowledge: f.knowledge.value.trim(),
        reason: f.reason.value,
        source: f.source.value,
        date: f.date.value || D.today(),
        image: pendingImage,
        status: '需巩固'
      };
      if (!item.question || !item.correctAnswer) { toast('题目和正确答案不能为空'); return; }
      state.mistakes.push(item);
      persist();
      pendingImage = '';
      toast('已保存，并归入「' + (item.knowledge || '未分类') + '」');
      switchView('list');
    });
  }

  function renderManualBox(box) {
    box.innerHTML =
      '<div class="card-sub" style="margin-top:14px">不上传图片，直接填写错题信息</div>' +
      '<form id="manualForm" autocomplete="off">' +
        '<div class="field"><label>题目内容 *</label><textarea name="question" required></textarea></div>' +
        '<div class="form-grid">' +
          '<div class="field"><label>我的答案</label><input name="myAnswer"></div>' +
          '<div class="field"><label>正确答案 *</label><input name="correctAnswer" required></div>' +
          '<div class="field"><label>学科</label><select name="subject">' + D.SUBJECTS.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>知识点</label><input name="knowledge" list="knowList2"><datalist id="knowList2">' + allKnowledgeOptions() + '</datalist></div>' +
          '<div class="field"><label>错误原因</label><select name="reason">' + D.REASONS.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>来源</label><select name="source">' + D.SOURCES.map(function (x) { return '<option>' + x + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>日期</label><input type="date" name="date" value="' + D.today() + '"></div>' +
        '</div>' +
        '<button type="submit" class="btn primary" style="margin-top:8px">保存错题</button>' +
      '</form>';
    bindEntrySubmit($('#manualForm'));
  }

  function previewHtml(src) {
    if (!src) return '';
    return '<img src="' + src + '" alt="题目图片预览" style="max-width:220px;max-height:140px;border-radius:8px;margin-top:8px;display:block">';
  }

  /* ---------- V3 错题本 ---------- */
  function renderList() {
    var knowledgeList = [];
    Object.keys(D.KNOWLEDGE).forEach(function (k) { knowledgeList = knowledgeList.concat(D.KNOWLEDGE[k]); });
    var list = filtered();
    var edit = rights().canEdit;

    $('#view-list').innerHTML =
      '<div class="card"><h2>错题本</h2><p class="card-sub">共 ' + list.length + ' 道（当前筛选）</p>' +
        '<div class="filters">' +
          '<div class="field"><label>学科</label><select data-filter="subject">' + opts(D.SUBJECTS, filters.subject) + '</select></div>' +
          '<div class="field"><label>知识点</label><select data-filter="knowledge">' + opts(knowledgeList, filters.knowledge) + '</select></div>' +
          '<div class="field"><label>错误原因</label><select data-filter="reason">' + opts(D.REASONS, filters.reason) + '</select></div>' +
          '<button class="btn ghost" data-action="reset-filter">重置筛选</button>' +
        '</div></div>' +
      (list.length ? '<div class="mistakes">' + list.map(function (m) { return mistakeCard(m, edit); }).join('') + '</div>'
                   : '<div class="card"><div class="empty"><div class="big">▤</div>没有符合条件的错题</div></div>');
  }

  function mistakeCard(m, edit) {
    return '<div class="mistake">' +
      '<div class="meta">' +
        '<span class="badge subject">' + esc(m.subject) + '</span>' +
        '<span class="badge knowledge">' + esc(m.knowledge) + '</span>' +
        '<span class="badge reason">' + esc(m.reason) + '</span>' +
        '<span class="badge ' + (m.status === '已掌握' ? 'mastered' : 'pending') + '">' + esc(m.status) + '</span>' +
      '</div>' +
      '<div class="q">' + esc(m.question) + '</div>' +
      (m.image ? '<img src="' + m.image + '" alt="错题图片">' : '') +
      '<div class="ans wrong">我的答案：<b>' + esc(m.myAnswer || '—') + '</b></div>' +
      '<div class="ans right">正确答案：<b>' + esc(m.correctAnswer) + '</b></div>' +
      '<div class="foot"><span>' + esc(m.source) + ' · ' + esc(m.date) + '</span>' +
        '<span class="ops">' +
          '<button class="btn ghost btn-sm" data-action="view" data-id="' + m.id + '">详情</button>' +
          (edit ? '<button class="btn ghost btn-sm" data-action="toggle-status" data-id="' + m.id + '">' + (m.status === '已掌握' ? '标为待巩固' : '标为已掌握') + '</button>' +
                  '<button class="btn red btn-sm" data-action="delete" data-id="' + m.id + '">删除</button>' : '') +
        '</span></div></div>';
  }

  /* ---------- V4 错题重做 ---------- */
  var revealed = {};
  function renderRedo() {
    if (!rights().canRedo) {
      $('#view-redo').innerHTML = '<div class="card"><div class="notice">当前「' + state.role + '」视角为重做只读模式，请切换到学生视角进行重做练习。</div></div>';
      return;
    }
    var list = state.mistakes.filter(function (m) { return m.status === '需巩固'; })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
    $('#view-redo').innerHTML =
      '<div class="card"><h2>错题重做</h2><p class="card-sub">先自己想答案，再点「显示答案」核对，最后标记掌握情况</p></div>' +
      (list.length ? list.map(function (m) {
        return '<div class="mistake">' +
          '<div class="meta"><span class="badge subject">' + esc(m.subject) + '</span>' +
          '<span class="badge knowledge">' + esc(m.knowledge) + '</span>' +
          '<span class="badge reason">' + esc(m.reason) + '</span></div>' +
          '<div class="q">' + esc(m.question) + '</div>' +
          (m.image ? '<img src="' + m.image + '" alt="错题图片">' : '') +
          '<div class="reveal ' + (revealed[m.id] ? 'show' : '') + '">' +
            (revealed[m.id] ? '正确答案：<b>' + esc(m.correctAnswer) + '</b>' : '答案已遮住，先自己算一算……') +
          '</div>' +
          '<div class="ops">' +
            '<button class="btn ghost btn-sm" data-action="reveal" data-id="' + m.id + '">' + (revealed[m.id] ? '隐藏答案' : '显示答案') + '</button>' +
            '<button class="btn teal btn-sm" data-action="master" data-id="' + m.id + '">已掌握</button>' +
            '<button class="btn ghost btn-sm" data-action="keep" data-id="' + m.id + '">仍需巩固</button>' +
          '</div></div>';
      }).join('') : '<div class="card"><div class="empty"><div class="big">✓</div>太棒了，没有待巩固的错题！</div></div>');
  }

  /* ---------- V5 薄弱点分析 ---------- */
  function renderAnalysis() {
    var ms = state.mistakes;
    var reasonPairs = toPairs(countBy(ms, 'reason'));
    var knowPairs = toPairs(countBy(ms, 'knowledge'));
    var byDate = {};
    ms.forEach(function (m) { byDate[m.date] = (byDate[m.date] || 0) + 1; });
    var datePairs = Object.keys(byDate).sort().map(function (k) { return { label: k.slice(5), value: byDate[k] }; });
    var masterRate = ms.length ? Math.round(ms.filter(function (m) { return m.status === '已掌握'; }).length / ms.length * 100) : 0;
    var topReason = reasonPairs.length ? reasonPairs[0] : null;

    $('#view-analysis').innerHTML =
      '<div class="card"><h2>薄弱点分析</h2><p class="card-sub">共 ' + ms.length + ' 道错题 · 掌握率 ' + masterRate + '%' +
        (topReason ? ' · 最常见问题：<b>' + esc(topReason.label) + '</b>（' + topReason.value + ' 道）' : '') + '</p>' +
        (state.role === '老师' ? '<div class="notice">老师视角：以下为班级共性错题统计，可据此安排讲评重点。</div>' : '') +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h2>错误原因分布</h2><div id="chartReason"></div></div>' +
        '<div class="card"><h2>知识点错题排行</h2><div id="chartKnow"></div></div>' +
      '</div>' +
      '<div class="card"><h2>错题数量趋势（按日期）</h2><div id="chartDate"></div></div>';

    C.pie($('#chartReason'), reasonPairs);
    C.bar($('#chartKnow'), knowPairs.slice(0, 8), { labelW: 150 });
    C.line($('#chartDate'), datePairs);
  }

  /* ---------- V6 报告导出 ---------- */
  function renderReport() {
    var dates = state.mistakes.map(function (m) { return m.date; }).sort();
    var minDate = dates[0] || D.today();
    var maxDate = dates[dates.length - 1] || D.today();
    $('#view-report').innerHTML =
      '<div class="card"><h2>报告导出</h2><p class="card-sub">选择时间段，生成给家长或老师看的错题分析报告</p>' +
        '<div class="filters">' +
          '<div class="field"><label>开始日期</label><input type="date" id="rFrom" value="' + minDate + '"></div>' +
          '<div class="field"><label>结束日期</label><input type="date" id="rTo" value="' + maxDate + '"></div>' +
          '<button class="btn primary" data-action="gen-report">生成报告</button>' +
          '<button class="btn ghost" data-action="print">打印 / 存为 PDF</button>' +
        '</div></div>' +
      '<div id="reportOut"></div>';
  }

  function generateReport() {
    var from = $('#rFrom').value || '0000-00-00';
    var to = $('#rTo').value || '9999-99-99';
    var list = state.mistakes.filter(function (m) { return m.date >= from && m.date <= to; });
    var reasonPairs = toPairs(countBy(list, 'reason'));
    var knowPairs = toPairs(countBy(list, 'knowledge')).slice(0, 5);
    var mastered = list.filter(function (m) { return m.status === '已掌握'; }).length;
    var rate = list.length ? Math.round(mastered / list.length * 100) : 0;

    $('#reportOut').innerHTML = '<div class="report-paper">' +
      '<h3>五年级错题分析报告</h3>' +
      '<div class="report-meta">统计区间：' + from + ' 至 ' + to + ' · 生成视角：' + state.role + ' · 生成日期：' + D.today() + '</div>' +
      '<p>本时间段共记录错题 <b>' + list.length + '</b> 道，其中已掌握 <b>' + mastered + '</b> 道，掌握率 <b>' + rate + '%</b>。</p>' +
      '<h4>一、错误原因分布</h4><ul class="report-list">' +
        (reasonPairs.length ? reasonPairs.map(function (p) { return '<li>' + esc(p.label) + '：' + p.value + ' 道（' + Math.round(p.value / list.length * 100) + '%）</li>'; }).join('') : '<li>无数据</li>') +
      '</ul>' +
      '<h4>二、薄弱知识点 Top 5</h4><ul class="report-list">' +
        (knowPairs.length ? knowPairs.map(function (p) { return '<li>' + esc(p.label) + '：' + p.value + ' 道</li>'; }).join('') : '<li>无数据</li>') +
      '</ul>' +
      '<h4>三、建议</h4><ul class="report-list">' +
        (reasonPairs.length ? '<li>优先针对「' + esc(reasonPairs[0].label) + '」类错误做专项练习。</li>' : '') +
        (knowPairs.length ? '<li>安排「' + esc(knowPairs[0].label) + '」知识点的复习与讲评。</li>' : '') +
        '<li>将「需巩固」错题加入重做清单，每周复盘一次。</li>' +
      '</ul></div>';
    toast('报告已生成');
  }

  /* ---------- AI 设置 ---------- */
  function renderAISettings() {
    var cfg = D.loadAI();
    $('#view-ai').innerHTML =
      '<div class="card"><h2>AI 自动分析设置</h2>' +
        '<p class="card-sub">填入你自己的大模型接口，学生上传图片后即可自动读题、解题、标知识点。密钥只保存在本机浏览器，不会上传，也不经过任何第三方。</p>' +
        '<div class="notice warn">需要支持"图片输入"的多模态模型（如 OpenAI GPT-4o 兼容格式、通义千问 VL、智谱 GLM-4V 等）。接口需兼容 OpenAI 的 /chat/completions 格式。</div>' +
      '</div>' +
      '<div class="card"><h2>接口配置</h2>' +
        '<form id="aiForm" autocomplete="off">' +
          '<div class="field"><label>接口地址（Endpoint）</label>' +
            '<input name="endpoint" value="' + esc(cfg.endpoint) + '" placeholder="https://你的接口/v1/chat/completions"></div>' +
          '<div class="field"><label>API 密钥（Key）</label>' +
            '<input name="apiKey" type="password" value="' + esc(cfg.apiKey) + '" placeholder="sk-..."></div>' +
          '<div class="field"><label>模型名（Model）</label>' +
            '<input name="model" value="' + esc(cfg.model) + '" placeholder="魔搭填：OpenBMB/MiniCPM-V-4.7-35B-A3B"></div>' +
          '<label class="switch-row"><input type="checkbox" name="enabled" ' + (cfg.enabled ? 'checked' : '') + '> 开启 AI 自动分析</label>' +
          '<div style="margin-top:16px"><button type="button" class="btn teal" data-action="fill-modelscope">一键填入魔搭配置</button> ' +
          '<button type="submit" class="btn primary">保存设置</button> ' +
          '<button type="button" class="btn ghost" data-action="test-ai">测试连接</button></div>' +
          '<p class="hint">第一次配置：点「一键填入魔搭配置」自动填好地址和模型名，只需粘贴密钥即可。</p>' +
        '</form>' +
        '<div id="aiTestResult" class="analysis-status" hidden></div>' +
      '</div>' +
      '<div class="card"><h2>怎么配？（第一次使用）</h2>' +
        '<ol class="report-list">' +
          '<li>选一个支持看图的大模型平台，注册并开通 API（很多平台有免费额度）。</li>' +
          '<li>在平台里创建 API Key，并记下它的接口地址和模型名。</li>' +
          '<li>把三项填到上面，勾选"开启 AI 自动分析"，点"测试连接"确认可用。</li>' +
          '<li>回到"录入错题"，学生只需上传图片，AI 会自动填好题目、答案、错因和知识点。</li>' +
        '</ol>' +
        '<p class="hint">提示：如果测试连接报"跨域/无法连接"，说明该平台不允许浏览器直接调用，需要换一个支持跨域的接口，或用本地代理转发。</p>' +
      '</div>';

    $('#aiForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target.elements;
      D.saveAI({
        endpoint: f.endpoint.value.trim(),
        apiKey: f.apiKey.value.trim(),
        model: f.model.value.trim(),
        enabled: f.enabled.checked
      });
      toast('AI 设置已保存到本机');
    });
  }

  function testAI() {
    var f = $('#aiForm').elements;
    var cfg = {
      endpoint: f.endpoint.value.trim(),
      apiKey: f.apiKey.value.trim(),
      model: f.model.value.trim()
    };
    if (!cfg.endpoint || !cfg.apiKey || !cfg.model) { toast('请先填写接口地址、密钥和模型名'); return; }
    var box = $('#aiTestResult');
    box.hidden = false;
    box.className = 'analysis-status loading';
    box.textContent = '正在测试连接…';
    window.MBAI.testConnection(cfg).then(function () {
      box.className = 'analysis-status done';
      box.textContent = '连接成功！模型可以正常调用。记得点"保存设置"并勾选开启。';
    }).catch(function (err) {
      box.className = 'analysis-status error';
      box.textContent = '连接失败：' + err.message;
    });
  }

  /* ---------- V7 角色切换 ---------- */
  function renderRole() {
    $('#view-role').innerHTML =
      '<div class="card"><h2>角色视角</h2><p class="card-sub">原型用视角切换模拟权限，正式版需接入账号登录</p></div>' +
      '<div class="roles">' + Object.keys(D.ROLES).map(function (r) {
        var info = D.ROLES[r];
        return '<div class="role-card ' + (r === state.role ? 'current' : '') + '" data-action="set-role" data-role="' + r + '">' +
          '<div class="icon">' + (r === '学生' ? '✎' : r === '家长' ? '⌂' : '▣') + '</div>' +
          '<h3>' + r + (r === state.role ? '（当前）' : '') + '</h3><p>' + info.desc + '</p></div>';
      }).join('') + '</div>' +
      '<div class="card" style="margin-top:18px"><h2>数据管理</h2>' +
        '<p class="card-sub">数据保存在本机浏览器，清除后无法恢复</p>' +
        '<button class="btn red" data-action="reset-data">清空全部数据</button></div>';
  }

  /* ---------- 弹窗：详情 ---------- */
  function openModal(id) {
    var m = state.mistakes.find(function (x) { return x.id === id; });
    if (!m) return;
    var mask = $('#modalMask');
    mask.innerHTML = '<div class="modal-box">' +
      '<h2>错题详情</h2>' +
      '<div class="meta" style="margin-bottom:12px">' +
        '<span class="badge subject">' + esc(m.subject) + '</span>' +
        '<span class="badge knowledge">' + esc(m.knowledge) + '</span>' +
        '<span class="badge reason">' + esc(m.reason) + '</span></div>' +
      '<div class="q" style="font-size:18px;margin-bottom:10px">' + esc(m.question) + '</div>' +
      (m.image ? '<img src="' + m.image + '" alt="错题图片" style="max-width:100%;max-height:260px;border-radius:8px">' : '') +
      '<div class="ans wrong" style="font-size:15px;margin-top:10px">我的答案：<b>' + esc(m.myAnswer || '—') + '</b></div>' +
      '<div class="ans right" style="font-size:15px">正确答案：<b>' + esc(m.correctAnswer) + '</b></div>' +
      '<div class="ans">来源：' + esc(m.source) + ' · 日期：' + esc(m.date) + ' · 状态：' + esc(m.status) + '</div>' +
      '<div style="margin-top:18px"><button class="btn ghost" data-action="close-modal">关闭</button></div></div>';
    mask.hidden = false;
  }
  function closeModal() { $('#modalMask').hidden = true; $('#modalMask').innerHTML = ''; }

  /* ---------- 事件委托 ---------- */
  document.addEventListener('click', function (e) {
    var navBtn = e.target.closest('[data-view]');
    if (navBtn) { switchView(navBtn.getAttribute('data-view')); return; }

    var el = e.target.closest('[data-action]');
    if (!el) {
      if (e.target.id === 'modalMask') closeModal();
      return;
    }
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');
    var item = id ? state.mistakes.find(function (x) { return x.id === id; }) : null;

    if (action === 'go-entry') { switchView('entry'); }
    else if (action === 'go-redo') { switchView('redo'); }
    else if (action === 'go-analysis') { switchView('analysis'); }
    else if (action === 'go-role') { switchView('role'); }
    else if (action === 'clear-entry') { pendingImage = ''; $('#entryForm').reset(); $('#imgPreview').innerHTML = ''; }
    else if (action === 'reset-filter') { filters = { subject: '', knowledge: '', reason: '' }; renderList(); }
    else if (action === 'view') { openModal(id); }
    else if (action === 'close-modal') { closeModal(); }
    else if (action === 'delete') {
      if (!check('Edit')) return;
      if (!confirm('确定删除这道错题吗？')) return;
      state.mistakes = state.mistakes.filter(function (x) { return x.id !== id; });
      persist(); renderList(); toast('已删除');
    }
    else if (action === 'toggle-status' && item) {
      if (!check('Edit')) return;
      item.status = item.status === '已掌握' ? '需巩固' : '已掌握';
      persist(); renderList(); toast('已更新为「' + item.status + '」');
    }
    else if (action === 'reveal' && item) {
      revealed[id] = !revealed[id];
      renderRedo();
    }
    else if (action === 'master' && item) {
      item.status = '已掌握'; delete revealed[id];
      persist(); renderRedo(); toast('标记为已掌握，进步！');
    }
    else if (action === 'keep' && item) {
      revealed[id] = false; renderRedo(); toast('已保留在重做清单');
    }
    else if (action === 'gen-report') { generateReport(); }
    else if (action === 'fill-modelscope') {
      var af = $('#aiForm').elements;
      af.endpoint.value = 'https://api-inference.modelscope.cn/v1';
      af.model.value = 'OpenBMB/MiniCPM-V-4.7-35B-A3B';
      toast('已填入魔搭地址和可用视觉模型，现在粘贴密钥即可');
    }
    else if (action === 'test-ai') { testAI(); }
    else if (action === 'print') {
      if (!$('#reportOut').innerHTML) { toast('请先生成报告'); return; }
      window.print();
    }
    else if (action === 'set-role') {
      state.role = el.getAttribute('data-role');
      persist(); render(); toast('已切换到「' + state.role + '」视角');
    }
    else if (action === 'reset-data') {
      if (!confirm('确定清空全部错题数据吗？清空后无法恢复，请谨慎操作。')) return;
      state.mistakes = [];
      persist(); filters = { subject: '', knowledge: '', reason: '' }; revealed = {};
      render(); toast('已清空全部错题数据');
    }
  });

  document.addEventListener('change', function (e) {
    var f = e.target.getAttribute && e.target.getAttribute('data-filter');
    if (f) { filters[f] = e.target.value; renderList(); }
  });

  /* ---------- 启动 ---------- */
  if (!state.view) state.view = 'dashboard';
  renderNav();
  switchView(state.view);
})();
