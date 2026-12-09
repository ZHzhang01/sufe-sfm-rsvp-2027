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

for (const id of ['mode','lodging','travelMode']) el(id).addEventListener('change', updateFields);
updateFields();
form.hidden = false;

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (el('send').disabled) return;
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
  el('help').textContent = longMessage
    ? '回执内容较长。请复制回执全文，打开邮箱后粘贴并发送。'
    : '点击“打开邮箱发送”，核对后发送。使用网页版邮箱时，可复制回执全文。';
  el('copyStatus').textContent = '';
  const payload = Object.fromEntries(fields.filter(([key]) => values.has(key)).map(([key,label]) => [
    label, String(values.get(key)).trim() || '待补充'
  ]));
  payload._subject = subject;
  payload._replyto = String(values.get('email')).trim();
  payload._template = 'table';
  el('send').disabled = true;
  el('send').textContent = '正在提交…';
  el('waiting').hidden = true;
  const slowNotice = setTimeout(() => {
    el('waiting').hidden = false;
    el('waiting').textContent = '正在等待邮件服务确认，请勿重复提交。';
  }, 25000);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90000);
  let title, notice, showFallback = false;
  try {
    const response = await fetch('https://formsubmit.co/ajax/' + recipient, {
      method: 'POST', headers: {'Content-Type':'application/json', 'Accept':'application/json'},
      body: JSON.stringify(payload), signal: controller.signal
    });
    const data = await response.json();
    const serverMessage = String(data.message || '');
    if (/activat|confirm (?:the |your )?(?:email|form)/i.test(serverMessage)) {
      title = '会务邮箱待激活';
      notice = '邮件服务提示收件邮箱尚待确认。您可用下方的回执副本直接发给组织人。';
      showFallback = true;
    } else if (response.ok && (data.success === true || data.success === 'true')) {
      title = '回执已提交';
      notice = '邮件服务已受理这份回执。行程或报告有更新时，可使用同一邮箱再次填写或直接回复邀请邮件。';
    } else {
      throw new Error('Submission not confirmed');
    }
  } catch {
    title = '未能确认提交结果';
    notice = '浏览器未收到邮件服务的确认，但回执可能已经寄出。请勿立即重复提交。如需核实，请回复邀请邮件并注明姓名。';
  } finally {
    clearTimeout(slowNotice);
    clearTimeout(timeout);
    el('waiting').hidden = true;
    el('waiting').textContent = '';
    el('send').disabled = false;
    el('send').textContent = '确认参加并提交回执';
  }
  el('resultTitle').textContent = title;
  el('resultText').textContent = notice;
  el('fallback').open = showFallback;
  el('editor').hidden = true;
  el('result').hidden = false;
  el('result').focus();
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
el('edit').addEventListener('click', () => {
  el('result').hidden = true;
  el('editor').hidden = false;
  el('name').focus();
});
