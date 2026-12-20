/* data.js - 数据层：常量、示例数据、本地存储读写 */

window.MBData = (function () {
  'use strict';

  var STORAGE_KEY = 'mistake-book-v2';

  var SUBJECTS = ['数学', '语文', '英语'];
  var REASONS = ['概念不清', '计算失误', '审题错误', '不会做'];
  var SOURCES = ['试卷', '作业', '练习册'];
  var KNOWLEDGE = {
    '数学': ['小数运算', '分数运算', '简易方程', '长方体正方体', '因数倍数', '图形运动', '应用题'],
    '语文': ['字词', '阅读理解', '古诗文', '病句修改', '作文'],
    '英语': ['单词拼写', '语法', '阅读理解', '句型转换']
  };

  var ROLES = {
    '学生': { canAdd: true,  canEdit: true,  canRedo: true,  canExport: true,  desc: '录入错题、重做巩固、查看自己的分析' },
    '家长': { canAdd: false, canEdit: false, canRedo: false, canExport: true,  desc: '查看孩子错题与薄弱点，导出报告（只读）' },
    '老师': { canAdd: false, canEdit: false, canRedo: false, canExport: true,  desc: '批量查看班级共性错题，导出学情报告（只读）' }
  };

  // 已清空示例数据，平台从空白开始；录入的错题仍保存在本机浏览器
  var SEED = [];

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function uid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.mistakes)) return parsed;
      }
    } catch (e) { /* 存储不可用时使用种子数据 */ }
    var fresh = { mistakes: SEED.slice(), role: '学生' };
    save(fresh);
    return fresh;
  }

  function save(data) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); return true; }
    catch (e) { return false; }
  }

  function reset() {
    var fresh = { mistakes: SEED.slice(), role: '学生' };
    save(fresh);
    return fresh;
  }

  // AI 接口配置：单独存储，密钥只保存在本机浏览器
  var AI_KEY = 'mistake-book-ai-config';
  var AI_DEFAULT = {
    endpoint: '',   // OpenAI 兼容的 chat/completions 地址
    apiKey: '',     // 用户自己的 API Key
    model: '',      // 支持图片输入的多模态模型名
    enabled: false
  };

  function loadAI() {
    try {
      var raw = localStorage.getItem(AI_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return {
          endpoint: parsed.endpoint || '',
          apiKey: parsed.apiKey || '',
          model: parsed.model || '',
          enabled: !!parsed.enabled
        };
      }
    } catch (e) { /* 回退到默认 */ }
    return Object.assign({}, AI_DEFAULT);
  }

  function saveAI(cfg) {
    try {
      localStorage.setItem(AI_KEY, JSON.stringify({
        endpoint: cfg.endpoint || '',
        apiKey: cfg.apiKey || '',
        model: cfg.model || '',
        enabled: !!cfg.enabled
      }));
      return true;
    } catch (e) { return false; }
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    SUBJECTS: SUBJECTS,
    REASONS: REASONS,
    SOURCES: SOURCES,
    KNOWLEDGE: KNOWLEDGE,
    ROLES: ROLES,
    today: today,
    uid: uid,
    load: load,
    save: save,
    reset: reset,
    AI_KEY: AI_KEY,
    loadAI: loadAI,
    saveAI: saveAI
  };
})();
