/* ai.js - AI 识图分析：调用 OpenAI 兼容的多模态大模型，自动读题解题并归类 */

window.MBAI = (function () {
  'use strict';

  // 错题分析专用提示词（对应提示词模板里的"AI 分析专用提示词"）
  var SYSTEM_PROMPT =
    '你是小学五年级学科的错题分析师，擅长看懂学生作业和试卷上的手写内容。' +
    '请仔细分析这张错题图片，只输出一个 JSON 对象，不要输出任何其他文字，也不要用 markdown 代码块包裹。' +
    'JSON 字段如下：\n' +
    '{\n' +
    '  "question": "题目文字（完整转写图片中的题目）",\n' +
    '  "myAnswer": "图片中学生的手写答案；看不清则填空字符串",\n' +
    '  "correctAnswer": "正确答案（你自己解题得出，务必正确）",\n' +
    '  "reason": "错误原因，只能是四选一：概念不清 / 计算失误 / 审题错误 / 不会做",\n' +
    '  "subject": "学科，只能是三选一：数学 / 语文 / 英语",\n' +
    '  "knowledge": "知识点，用小学五年级课本标准表述，如小数乘法、简易方程、长方体正方体",\n' +
    '  "source": "来源，只能是三选一：试卷 / 作业 / 练习册；无法判断则填作业"\n' +
    '}\n' +
    '要求：解题步骤必须正确；知识点用词贴合五年级课本；看不清或图片中没有的内容不要臆造，相应字段填空字符串。';

  // 规范化接口地址：自动补全 /chat/completions 路径
  function normalizeEndpoint(endpoint) {
    var e = String(endpoint || '').trim().replace(/\/+$/, '');
    if (/\/chat\/completions$/.test(e)) return e;
    return e + '/chat/completions';
  }

  // 把 dataURL 拆成 { mimeType, base64 }
  function splitDataUrl(dataUrl) {
    var m = /^data:([^;]+);base64,(.*)$/.exec(dataUrl || '');
    if (m) return { mimeType: m[1], base64: m[2] };
    return { mimeType: 'image/jpeg', base64: String(dataUrl || '').replace(/^.*base64,/, '') };
  }

  // 从模型可能带 markdown 的输出里稳健提取 JSON
  function extractJSON(text) {
    if (typeof text !== 'string') throw new Error('模型返回内容为空');
    var t = text.trim();
    // 去掉 ```json ... ``` 包裹
    var fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
    if (fence) t = fence[1].trim();
    // 直接解析
    try { return JSON.parse(t); } catch (e) { /* 继续尝试 */ }
    // 截取第一个 { 到最后一个 }
    var start = t.indexOf('{');
    var end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(t.slice(start, end + 1)); } catch (e2) { /* 继续 */ }
    }
    throw new Error('无法从模型输出中解析出有效 JSON');
  }

  // 规整字段：把模型输出对齐到平台的固定选项
  function normalize(obj, dateStr) {
    var REASONS = ['概念不清', '计算失误', '审题错误', '不会做'];
    var SUBJECTS = ['数学', '语文', '英语'];
    var SOURCES = ['试卷', '作业', '练习册'];
    function pickOne(v, list, fallback) {
      for (var i = 0; i < list.length; i++) {
        if (v && v.indexOf(list[i]) >= 0) return list[i];
      }
      return fallback;
    }
    return {
      id: window.MBData.uid(),
      question: String(obj.question || '').trim(),
      myAnswer: String(obj.myAnswer || '').trim(),
      correctAnswer: String(obj.correctAnswer || '').trim(),
      reason: pickOne(obj.reason, REASONS, '概念不清'),
      subject: pickOne(obj.subject, SUBJECTS, '数学'),
      knowledge: String(obj.knowledge || '').trim() || '未分类',
      source: pickOne(obj.source, SOURCES, '作业'),
      date: dateStr || window.MBData.today(),
      image: '',       // 稍后由调用方填入 dataURL
      status: '需巩固'
    };
  }

  /**
   * 分析一张错题图片
   * @param {string} dataUrl  图片的 base64 dataURL
   * @param {object} cfg      { endpoint, apiKey, model }
   * @returns {Promise<object>} 结构化的错题对象
   */
  function analyze(dataUrl, cfg) {
    if (!cfg || !cfg.endpoint || !cfg.apiKey || !cfg.model) {
      return Promise.reject(new Error('请先在「AI 设置」中填写接口地址、密钥和模型名'));
    }
    var img = splitDataUrl(dataUrl);

    var body = {
      model: cfg.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', content: '请分析这张错题图片，按系统要求只输出 JSON。' },
            {
              type: 'image_url',
              image_url: { url: 'data:' + img.mimeType + ';base64,' + img.base64 }
            }
          ]
        }
      ],
      temperature: 0.2
    };

    return fetch(normalizeEndpoint(cfg.endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.apiKey
      },
      body: JSON.stringify(body)
    }).then(function (resp) {
      if (!resp.ok) {
        if (resp.status === 401) throw new Error('密钥无效或已过期（401），请检查 API Key');
        if (resp.status === 429) throw new Error('调用太频繁或额度不足（429），请稍后再试');
        if (resp.status === 403) throw new Error('没有权限调用该模型（403），请检查模型名与账号');
        throw new Error('接口请求失败（HTTP ' + resp.status + '）');
      }
      return resp.json();
    }).then(function (data) {
      var content = data && data.choices && data.choices[0] && data.choices[0].message &&
                    data.choices[0].message.content;
      if (!content) throw new Error('模型未返回有效内容');
      var obj = extractJSON(content);
      if (!obj.question) throw new Error('模型未能识别出题目，请换一张更清晰的图片');
      return normalize(obj, window.MBData.today());
    }).catch(function (err) {
      // 网络层错误（含 CORS）给出更明确的提示
      if (err instanceof TypeError) {
        throw new Error('无法连接接口，可能是地址错误或该平台不允许浏览器直接调用（跨域限制）');
      }
      throw err;
    });
  }

  /**
   * 连通性测试：发一条极简文本消息，验证地址/密钥/模型是否可用。
   * 用纯文本而非图片，避免视觉模型对占位小图报错导致误判。
   */
  function testConnection(cfg) {
    if (!cfg || !cfg.endpoint || !cfg.apiKey || !cfg.model) {
      return Promise.reject(new Error('请先在「AI 设置」中填写接口地址、密钥和模型名'));
    }
    var body = {
      model: cfg.model,
      messages: [{ role: 'user', content: '只回复两个字：正常' }],
      temperature: 0,
      max_tokens: 16
    };
    return fetch(normalizeEndpoint(cfg.endpoint), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.apiKey
      },
      body: JSON.stringify(body)
    }).then(function (resp) {
      // 先读文本，成功/失败都能拿到服务端原文
      return resp.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { /* 非 JSON 响应 */ }
        if (!resp.ok) {
          var detail = '';
          if (data) {
            detail = data.message || (data.error && (data.error.message || data.error)) || data.detail || '';
          }
          if (!detail) detail = text ? text.slice(0, 200) : '';
          var serverMsg = (data && data.error && data.error.message) || detail || '';
          var label = resp.status === 401 ? '密钥无效' :
                      resp.status === 403 ? (/email/i.test(serverMsg) ? '账号邮箱未验证' : '账号未实名认证') :
                      resp.status === 404 ? '地址或模型名不对' :
                      resp.status === 429 ? '额度不足或太频繁' : '请求失败';
          throw new Error('HTTP ' + resp.status + ' ' + label + '｜服务端原文：' + (detail || '（无）'));
        }
        var content = data && data.choices && data.choices[0] && data.choices[0].message &&
                      data.choices[0].message.content;
        if (!content) throw new Error('模型未返回内容｜服务端原文：' + (text ? text.slice(0, 200) : '（空）'));
        return true;
      });
    }).catch(function (err) {
      if (err instanceof TypeError) {
        throw new Error('无法连接接口（地址填错，或该平台禁止浏览器跨域调用）');
      }
      throw err;
    });
  }

  return { analyze: analyze, testConnection: testConnection, SYSTEM_PROMPT: SYSTEM_PROMPT };
})();
