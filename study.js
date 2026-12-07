const cards = [
  ['What does factor one ask?', 'Purpose and character. Ask what the user does with the work and whether the use serves a different purpose.'],
  ['What does factor two ask?', 'Nature of the work. Consider whether the source is primarily creative or factual, and whether it was published.'],
  ['What does factor three ask?', 'Amount and substantiality. Consider how much was taken, its importance, and how much the new purpose reasonably calls for.'],
  ['What does factor four ask?', 'Market effect. Consider whether the use substitutes for the original or harms a relevant potential market.'],
  ['What distinguishes Google Books from TVEyes?', 'Google Books returned limited text snippets. The TVEyes Watch function gave subscribers access to substantial broadcast content, which mattered to the amount and market analysis.'],
];

const questions = [
  {
    prompt: 'Which factor asks whether a service could replace demand for a licensed use?',
    choices: ['Purpose and character', 'Nature of the work', 'Market effect'],
    answer: 2,
    reason: 'Market effect considers whether people might use the service in place of the original or a relevant licensed use.',
  },
  {
    prompt: 'Which fact best explains why Google Books and TVEyes received different treatment?',
    choices: ['How much material users could access through each service', 'Whether the services used a search index', 'Whether either service copied complete works'],
    answer: 0,
    reason: 'Both services copied material for search. Google displayed limited snippets, while the challenged TVEyes function let users watch substantial broadcast content.',
  },
  {
    prompt: 'A fictional archive switches from brief text snippets to playable ten-minute clips. Which two factors should you revisit first?',
    choices: ['Nature of the work and purpose', 'Amount and substantiality, and market effect', 'Purpose and nature of the work only'],
    answer: 1,
    reason: 'The clips change how much users can access and may substitute for licensed viewing. Evidence about how subscribers use the clips and whether comparable licenses exist would help assess that possibility.',
  },
];

const byId = (id) => document.getElementById(id);
const sections = [...document.querySelectorAll('main .panel')];
const sectionButtons = [...document.querySelectorAll('nav [data-view]')];

document.querySelectorAll('[data-view]').forEach((button) => {
  button.addEventListener('click', () => {
    const view = button.dataset.view;
    sections.forEach((section) => { section.hidden = section.id !== view; });
    sectionButtons.forEach((item) => {
      if (item.dataset.view === view) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    byId(view + '-title').focus();
  });
});

let cardIndex = 0;
const flip = byId('flip');

function showCardAnswer(visible) {
  byId('card-answer').hidden = !visible;
  flip.textContent = visible ? 'Hide answer' : 'Reveal answer';
  flip.setAttribute('aria-expanded', String(visible));
}

function renderCard() {
  const [question, answer] = cards[cardIndex];
  byId('card-count').textContent = 'Card ' + (cardIndex + 1) + ' of ' + cards.length;
  byId('card-question').textContent = question;
  byId('card-answer').textContent = answer;
  showCardAnswer(false);
  byId('previous').disabled = cardIndex === 0;
  byId('next').disabled = cardIndex === cards.length - 1;
}

flip.addEventListener('click', () => showCardAnswer(byId('card-answer').hidden));
byId('previous').addEventListener('click', () => {
  cardIndex -= 1;
  renderCard();
  flip.focus();
});
byId('next').addEventListener('click', () => {
  cardIndex += 1;
  renderCard();
  flip.focus();
});

let questionIndex = 0;
let score = 0;
const form = byId('quiz-form');
const choices = byId('choices');
const feedback = byId('feedback');
const check = byId('check');
const advance = byId('advance');
const retry = byId('retry');

function renderQuestion() {
  const current = questions[questionIndex];
  form.hidden = false;
  advance.hidden = true;
  retry.hidden = true;
  feedback.textContent = '';
  check.disabled = false;
  byId('question-count').textContent = 'Question ' + (questionIndex + 1) + ' of ' + questions.length;
  byId('question').textContent = current.prompt;
  choices.replaceChildren();
  current.choices.forEach((choice, index) => {
    const label = document.createElement('label');
    label.className = 'option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'answer';
    input.value = index;
    input.required = true;
    label.append(input, document.createTextNode(choice));
    choices.append(label);
  });
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const selected = new FormData(form).get('answer');
  if (check.disabled || selected === null) return;

  const current = questions[questionIndex];
  const correct = Number(selected) === current.answer;
  if (correct) score += 1;
  feedback.textContent = (correct ? 'Correct. ' : 'Best answer: ' + current.choices[current.answer] + '. ') + current.reason;
  check.disabled = true;
  choices.querySelectorAll('input').forEach((input) => { input.disabled = true; });
  advance.textContent = questionIndex === questions.length - 1 ? 'See results' : 'Next question';
  advance.hidden = false;
  advance.focus();
});

advance.addEventListener('click', () => {
  questionIndex += 1;
  if (questionIndex === questions.length) {
    form.hidden = true;
    advance.hidden = true;
    feedback.textContent = 'You answered ' + score + ' of ' + questions.length + ' questions correctly.';
    retry.hidden = false;
    retry.focus();
    return;
  }
  renderQuestion();
  choices.querySelector('input').focus();
});

retry.addEventListener('click', () => {
  score = 0;
  questionIndex = 0;
  renderQuestion();
  choices.querySelector('input').focus();
});

renderCard();
renderQuestion();
