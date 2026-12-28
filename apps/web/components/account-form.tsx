'use client';
import { NAME_LENGTH } from '@boomyard/core';
import { useActionState } from 'react';
import { enter, newPassword, removeAccount, type FormState } from '@/app/(site)/login/actions';

const TROUBLE: Record<NonNullable<FormState['trouble']>, string> = {
  'bad-name': `Use 3 to ${NAME_LENGTH} letters or numbers. Names of fighters are not allowed.`,
  taken: 'This name is taken. Try another one.',
  'short-password': 'The password needs at least 8 characters.',
  'long-password': 'The password can have at most 100 characters.',
  'easy-password': 'This password is too easy to guess.',
  wrong: 'The name or the password is wrong.',
  wait: 'Too many tries. Wait a while, and try again.',
  away: 'Accounts do not work right now. You can still play as a guest.',
};
const NONE: FormState = { trouble: null };

const Password = ({ label, name = 'password', isNew }: { label: string; name?: string; isNew: boolean }) => (
  <label className="field">
    {label}
    <input
      type="password"
      name={name}
      required
      minLength={isNew ? 8 : undefined}
      maxLength={100}
      autoComplete={isNew ? 'new-password' : 'current-password'}
    />
  </label>
);
const Answer = ({ state, good }: { state: FormState; good?: string }) => (
  <p role="status">{state.trouble ? TROUBLE[state.trouble] : state.saved ? good : ''}</p>
);

export function EnterForm({ isNew }: { isNew: boolean }) {
  const [state, action, busy] = useActionState(enter, NONE);
  return (
    <form className="account-form" action={action}>
      <input type="hidden" name="new" value={isNew ? 'yes' : 'no'} />
      <label className="field">
        Player name
        <input
          name="name"
          required
          maxLength={NAME_LENGTH}
          defaultValue={state.name}
          autoComplete="username"
          autoCapitalize="off"
          spellCheck={false}
        />
      </label>
      <Password label="Password" isNew={isNew} />
      <Answer state={state} />
      <button className="button" disabled={busy}>
        {busy ? 'One moment' : isNew ? 'Create account' : 'Log in'}
      </button>
    </form>
  );
}

export function PasswordForm() {
  const [state, action, busy] = useActionState(newPassword, NONE);
  return (
    <form className="account-form" action={action}>
      <Password label="Old password" name="old" isNew={false} />
      <Password label="New password" isNew />
      <Answer state={state} good="Saved. Your other devices are logged out." />
      <button className="button light" disabled={busy}>
        Change password
      </button>
    </form>
  );
}

export function DeleteForm() {
  const [state, action, busy] = useActionState(removeAccount, NONE);
  return (
    <form className="account-form" action={action}>
      <Password label="Your password" isNew={false} />
      <Answer state={state} />
      <button className="button dark" disabled={busy}>
        Delete for ever
      </button>
    </form>
  );
}
