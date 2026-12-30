/* Reviews and ideas: stars, a review and what they would like added, all optional but not all empty. What is sent goes
   only to the owner's private page (/usage). Every Saturday's notification opens this page (app/push.py). */
const FB = (() => {
  const form = $('#fbForm'), WORDS = ['', 'Not for me', 'Could be better', 'It\u2019s okay', 'I like it', 'I love it'];
  const stars = () => +(form.querySelector('[name=fbStars]:checked')?.value || 0);
  const say = (text, bad) => { $('#fbMsg').innerHTML = text ? `<div class="note${bad ? ' warn' : ''}">${esc(text)}</div>` : ''; };
  function light() { const n = stars(); form.querySelectorAll('.fbStars label').forEach((l, i) => l.classList.toggle('lit', i < n)); $('#fbWord').textContent = WORDS[n]; }

  $('#fbStars').innerHTML = WORDS.slice(1).map((w, i) => `<label><input type="radio" name="fbStars" value="${i + 1}" aria-label="${i + 1} star${i ? 's' : ''}: ${w}"><svg aria-hidden="true"><use href="#i-star"/></svg></label>`).join('');
  form.addEventListener('change', light);
  form.addEventListener('input', () => say(''));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const body = { stars: stars(), review: $('#fbReview').value.trim(), idea: $('#fbIdea').value.trim(), name: $('#fbName').value.trim() };
    if (!body.stars && !body.review && !body.idea) return say('Choose some stars or write something first.', true);
    $('#fbSend').disabled = true;
    try {
      const r = await api('/api/feedback', { method: 'POST', body: JSON.stringify(body) });
      USAGE.did('feedback'); form.reset(); light(); say(r.message);
    } catch (err) { say(err.message, true); }            // what they wrote stays in the boxes
    $('#fbSend').disabled = false;
  });
  return { show() { say(''); } };
})();
