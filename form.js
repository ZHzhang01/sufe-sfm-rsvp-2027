'use strict';
const form = document.querySelector('#rsvp');
const el = id => document.getElementById(id);
const recipient = 'zhangzhiheng@mail.shufe.edu.cn';
const fields = [
  ['name', '姓名'], ['email', '邮箱地址'], ['mode', '参会方式'],
  ['lodging', '住宿需求'], ['checkIn', '预计入住日期'], ['checkOut', '预计退房日期'],
  ['travelMode', '行程状态'], ['inTrip', '来程航班／车次'], ['inTime', '抵沪日期及时间'],
  ['inStop', '抵沪机场／高铁站'], ['outTrip', '返程航班／车次'], ['outTime', '离沪日期及时间'],
  ['outStop', '离沪机场／高铁站'], ['talkTitle', '报告题目'], ['abstract', '报告摘要'], ['bio', '报告人简介']
];

function showFields(id, visible) {
  const area = el(id);
  area.hidden = !visible;
  area.querySelectorAll('input, select').forEach(field => { field.disabled = !visible; });
}

function updateFields() {
  const onsite = el('mode').value === '现场参会';
  showFields('onsite', onsite);
  showFields('hotel', onsite && el('lodging').value === '需要安排');
  showFields('journey', onsite && el('travelMode').value === '填写已知行程');
}

const apiOrigin = 'https://sufe-sfm-rsvp-2027.green-pearl-1123.chatgpt.site';
let collectorReady = false;
let submitting = false;
let lastAttempt;

async function checkCollector() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(apiOrigin + '/api/ready', {
      credentials: 'omit', signal: controller.signal, redirect: 'error'
    });
    if (response.ok) {
      const data = await response.json();
      collectorReady = data.ready === true && data.recipient === recipient;
    }
  } catch {
    // The direct email route also works when the collection service is unreachable.
  } finally {
    clearTimeout(timeout);
  }
}
checkCollector();

function newAttempt(signature) {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return {
    signature,
    requestId: Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''),
    useCollector: collectorReady,
    confirmed: false
  };
}

for (const id of ['mode','lodging','travelMode']) el(id).addEventListener('change', updateFields);
updateFields();
form.hidden = false;

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting) return;
  el('saveError').textContent = '';
  const values = new FormData(form);
  for (const [first, last, message, allowEqual] of [
    ['checkIn','checkOut','退房日期须晚于入住日期。',false],
    ['inTime','outTime','请核对抵沪和离沪时间。',true]
  ]) {
    const a = values.get(first), b = values.get(last);
    if (a && b && (b < a || (!allowEqual && a === b))) {
      el('saveError').textContent = message;
      el(last).focus();
      return;
    }
  }

  const subject = '首届统计基础模型会议参会回执｜' + String(values.get('name')).trim();
  const paragraphs = fields.filter(([key]) => values.has(key)).map(([key,label]) => {
    let value = String(values.get(key)).trim();
    if (key === 'inTime' || key === 'outTime') value = value.replace('T',' ');
    return label + '：' + (value || '待补充');
  });
  const content = paragraphs.join('\r\n');
  el('body').value = subject + '\r\n\r\n' + content;
  const draft = 'mailto:' + recipient + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(content);
  const longMessage = draft.length > 1900;
  el('draft').href = longMessage ? 'mailto:' + recipient + '?subject=' + encodeURIComponent(subject) : draft;
  el('copyStatus').textContent = '';
  const entry = Object.fromEntries(values);
  const signature = JSON.stringify(entry);
  if (lastAttempt?.signature !== signature) lastAttempt = newAttempt(signature);
  if (lastAttempt.confirmed) {
    el('editor').hidden = true;
    el('result').hidden = false;
    el('result').focus();
    return;
  }
  const useCollector = lastAttempt.useCollector;
  const mailFields = new URLSearchParams();
  for (const [key, label] of fields) {
    if (values.has(key)) mailFields.set(label, String(values.get(key)).trim() || '待补充');
  }
  mailFields.set('_subject', subject);
  mailFields.set('_template', 'table');

  submitting = true;
  el('send').disabled = true;
  el('edit').hidden = true;
  el('retry').hidden = true;
  el('editor').hidden = true;
  el('result').hidden = false;
  el('resultTitle').textContent = '正在提交回执…';
  el('resultText').textContent = '请保留此页面，收到确认后会自动显示结果。';
  el('fallback').hidden = true;
  el('fallback').open = false;
  el('result').focus();

  const slowNotice = setTimeout(() => {
    el('resultText').textContent = '仍在等待服务确认。您可以先复制下方的回执留存。';
    el('fallback').hidden = false;
    el('draft').hidden = true;
    el('help').textContent = '回执仍在提交中，请先保留此页。';
  }, 2000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), useCollector ? 12000 : 30000);
  let serverError = '';
  let mailRejected = false;
  try {
    const response = await fetch(useCollector ? apiOrigin + '/api/submit' : 'https://formsubmit.co/ajax/' + recipient, {
      method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
      headers: {Accept: 'application/json'},
      body: useCollector ? JSON.stringify({requestId: lastAttempt.requestId, fields: entry}) : mailFields
    });
    const data = await response.json();
    if (useCollector) {
      if (!response.ok || !/^[a-f0-9]{48}$/.test(String(data.receipt))) {
        if (response.status === 400 && typeof data.error === 'string') serverError = data.error;
        throw new Error('Receipt not confirmed');
      }
      el('resultTitle').textContent = '回执已登记';
      el('resultText').textContent = '会务组已收到您的参会信息。行程或报告有更新时，可直接回复邀请邮件。';
    } else {
      mailRejected = String(data.success) === 'false' || /activat|confirm (?:the |your )?(?:email|form)/i.test(String(data.message));
      if (!response.ok || String(data.success) !== 'true' || mailRejected) {
        throw new Error('Email service did not confirm receipt');
      }
      el('resultTitle').textContent = '回执已提交';
      el('resultText').textContent = '邮件服务已受理这份回执。行程或报告有更新时，可直接回复邀请邮件。';
    }
    lastAttempt.confirmed = true;
  } catch {
    el('resultTitle').textContent = serverError ? '请检查回执内容' : '尚未收到提交确认';
    el('resultText').textContent = serverError || (useCollector
      ? '请点击“重新确认提交”。系统会核对同一份回执，避免重复登记。'
      : '回执可能已寄出。请保留下方副本；如需核实，可直接回复邀请邮件。');
    if (mailRejected) {
      el('resultTitle').textContent = '请通过邮箱发送回执';
      el('resultText').textContent = '自动投递未获确认。请使用下方回执副本寄给会务组。';
    }
    el('retry').hidden = !useCollector || Boolean(serverError);
    el('fallback').open = true;
  } finally {
    clearTimeout(slowNotice);
    clearTimeout(timeout);
    el('help').textContent = longMessage
      ? '回执较长。如需补寄，请复制全文，打开邮箱后粘贴并发送。'
      : '如需补寄，可打开邮箱发送，或复制全文后回复邀请邮件。';
    el('edit').hidden = false;
    el('fallback').hidden = false;
    el('draft').hidden = false;
    el('send').disabled = false;
    submitting = false;
  }
});

el('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el('body').value);
    el('copyStatus').textContent = '回执全文已复制。';
  } catch {
    el('body').focus();
    el('body').select();
    el('copyStatus').textContent = '全文已选中，请使用复制命令。';
  }
});
el('retry').addEventListener('click', () => form.requestSubmit());
el('edit').addEventListener('click', () => {
  el('result').hidden = true;
  el('editor').hidden = false;
  el('name').focus();
});
