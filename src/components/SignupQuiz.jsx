import React, { useState } from 'react';

// Optional questions after the email box. One per screen, each can be
// skipped, and each tap saves at once. Keys and answers must match
// functions/api/_quiz.js.
const QUESTIONS = [
  {
    key: 'q_records',
    ask: 'What do you mostly record?',
    answers: ['sales calls', 'team meetings', 'client calls', 'interviews', 'videos to camera', 'something else'],
  },
  { key: 'q_team_size', ask: 'How many people are in your team?', answers: ['just me', '2 to 10', '11 to 50', 'more than 50'] },
  { key: 'q_notes_to', ask: 'Where do your notes need to end up?', answers: ['a CRM', 'Notion', 'Google Docs', 'Slack', 'email', 'nowhere yet'] },
];

const label = (a) => a.charAt(0).toUpperCase() + a.slice(1);

export default function SignupQuiz() {
  const [step, setStep] = useState(-1); // -1 = offer, QUESTIONS.length = done
  const [note, setNote] = useState('');

  const answer = async (key, value) => {
    setNote('');
    setStep((s) => s + 1);
    try {
      const response = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ question: key, answer: value }),
      });
      if (response.status === 401) {
        setStep(QUESTIONS.length);
        return;
      }
      if (!response.ok) setNote("That one didn't save. Carry on, or skip.");
    } catch {
      setNote("That one didn't save. Carry on, or skip.");
    }
  };

  if (step === -1) {
    return (
      <div className="mt-4">
        <p className="text-sm text-[var(--fg-muted)] mb-3">3 quick questions so the tips fit what you do? All optional.</p>
        <div className="flex gap-3 justify-center">
          <button type="button" onClick={() => setStep(0)} className="shrink-0 whitespace-nowrap px-5 py-2.5 rounded-full font-semibold bg-[var(--brand-fill)] hover:bg-[var(--brand-hover)] text-[var(--on-brand)]">
            Answer 3 questions
          </button>
          <button type="button" onClick={() => setStep(QUESTIONS.length + 1)} className="shrink-0 whitespace-nowrap px-4 py-2.5 rounded-full text-[var(--fg-muted)] hover:text-[var(--fg)]">
            No thanks
          </button>
        </div>
      </div>
    );
  }

  if (step === QUESTIONS.length) {
    return <p className="mt-4 text-sm text-[var(--fg-muted)]" role="status">Thanks. That helps me send tips that fit.</p>;
  }
  if (step > QUESTIONS.length) return null;

  const q = QUESTIONS[step];
  return (
    <fieldset className="mt-4 text-left max-w-xl mx-auto" aria-live="polite">
      <legend className="text-base font-semibold mb-1">{q.ask}</legend>
      <p className="text-xs text-[var(--fg-faint)] mb-3">
        Question {step + 1} of {QUESTIONS.length}
      </p>
      <div className="flex flex-wrap gap-2">
        {q.answers.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => answer(q.key, a)}
            className="px-4 py-2.5 rounded-full border border-[var(--line)] bg-[var(--bg-soft)] hover:border-[var(--brand)] text-[var(--fg)]"
          >
            {label(a)}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => setStep((s) => s + 1)} className="mt-3 text-sm text-[var(--fg-muted)] underline">
        Skip
      </button>
      {note && <p className="text-sm text-[var(--bad)] mt-2">{note}</p>}
    </fieldset>
  );
}
