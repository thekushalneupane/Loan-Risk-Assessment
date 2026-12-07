const $ = s => document.querySelector(s);
const form = $('#form'), panel = $('#panel'), arc = $('#arc'), tick = $('#tick'),
      num = $('#num'), title = $('#decision'), note = $('#note'), verdict = $('#verdict'),
      btn = $('#go'), lti = $('#lti'), zones = document.querySelectorAll('.zone');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const OUTCOMES = {
  'Approve':       ['approve', 'Low expected risk. This applicant looks safe to approve.'],
  'Manual Review': ['review',  'A borderline profile. An underwriter should take a closer look.'],
  'Reject':        ['reject',  'High expected risk of default. Approval is not recommended.'],
};

let shown = 0;

function countTo(target) {
  if (reduced) { shown = target; num.innerHTML = `${target.toFixed(1)}<i>%</i>`; return; }
  const from = shown, t0 = performance.now(), dur = 1200;
  const step = now => {
    const k = Math.min((now - t0) / dur, 1), e = 1 - Math.pow(1 - k, 4);
    shown = from + (target - from) * e;
    num.innerHTML = `${shown.toFixed(1)}<i>%</i>`;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function placeTick(t) {
  const a = Math.PI * (1 - t), c = Math.cos(a), s = Math.sin(a);
  tick.setAttribute('x1', 100 + 69 * c); tick.setAttribute('y1', 100 - 69 * s);
  tick.setAttribute('x2', 100 + 87 * c); tick.setAttribute('y2', 100 - 87 * s);
}

function swap(heading, text) {
  verdict.classList.remove('swap'); void verdict.offsetWidth; verdict.classList.add('swap');
  title.textContent = heading; note.textContent = text;
}

function render(r) {
  const p = r.default_probability, t = r.threshold;
  const decision = r.decision ?? (p < 0.3 ? 'Approve' : p > 0.7 ? 'Reject' : 'Manual Review');
  const [state, text] = OUTCOMES[decision];
  const flagged = (r.default_prediction ?? (p >= t ? 1 : 0)) === 1;

  panel.dataset.state = state;
  panel.classList.add('done');
  zones.forEach(z => z.classList.toggle('on', z.dataset.k === state));
  placeTick(t);
  arc.style.strokeDashoffset = 100 * (1 - p);
  countTo(p * 100);
  swap(decision, `${text} The model ${flagged ? 'flags' : 'does not flag'} this applicant at its ${(t * 100).toFixed(0)}% cutoff.`);
}

function showError(msg) {
  panel.dataset.state = 'error';
  panel.classList.remove('done');
  arc.style.strokeDashoffset = 100;
  shown = 0; num.innerHTML = '&ndash;';
  swap("Couldn't assess", msg);
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const f = new FormData(form);
  const n = k => (f.get(k) === '' ? null : Number(f.get(k)));
  const payload = {
    person_age: n('person_age'),
    person_income: n('person_income'),
    person_home_ownership: f.get('person_home_ownership'),
    person_emp_length: n('person_emp_length'),
    loan_intent: f.get('loan_intent'),
    loan_grade: f.get('loan_grade'),
    loan_amnt: n('loan_amnt'),
    loan_int_rate: n('loan_int_rate'),
    loan_percent_income: n('loan_amnt') / n('person_income'),
    cb_person_default_on_file: f.get('cb_person_default_on_file'),
    cb_person_cred_hist_length: n('cb_person_cred_hist_length'),
  };

  btn.classList.add('loading'); btn.textContent = 'Assessing';
  try {
    const res = await fetch('/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      showError(res.status === 422
        ? 'Some values are outside the accepted range. Check the fields and try again.'
        : 'The server returned an error. Check that the API is running and try again.');
      return;
    }
    render(await res.json());
  } catch {
    showError('Could not reach the API. Start the server with uvicorn and try again.');
  } finally {
    btn.classList.remove('loading'); btn.textContent = 'Assess risk';
  }
});

function updateLti() {
  const a = +form.loan_amnt.value, i = +form.person_income.value;
  lti.textContent = a && i ? `${Math.round((a / i) * 100)}% of annual income` : '';
}
form.addEventListener('input', updateLti);

$('#example').addEventListener('click', () => {
  const v = { person_age: 30, person_income: 85000, person_emp_length: 5, loan_intent: 'EDUCATION',
              loan_amnt: 20000, loan_int_rate: 11.11, cb_person_cred_hist_length: 6 };
  for (const [k, x] of Object.entries(v)) form.elements[k].value = x;
  form.elements.person_home_ownership.value = 'MORTGAGE';
  form.elements.loan_grade.value = 'B';
  form.elements.cb_person_default_on_file.value = 'N';
  updateLti();
});
