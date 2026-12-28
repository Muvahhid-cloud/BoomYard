'use server';
import { redirect } from 'next/navigation';
import { database, hasDatabase } from '@/lib/db';
import * as players from '@/lib/players';
import { currentPlayer, forgetPlayer, rememberPlayer, visitorAddress } from '@/lib/session';

export type FormState = { trouble: players.Trouble | 'away' | null; name?: string; saved?: boolean };
const AWAY: FormState = { trouble: 'away' };

// Everything in a form comes from outside, so it can be missing or of a wrong kind
function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value.slice(0, 200) : '';
}

/** Creates an account or logs in, depending on the button */
export async function enter(_: FormState, form: FormData): Promise<FormState> {
  if (!hasDatabase()) return AWAY;
  const name = text(form, 'name');
  try {
    const open = form.get('new') === 'yes' ? players.signUp : players.logIn;
    const answer = await open(await database(), name, text(form, 'password'), await visitorAddress());
    if (!answer.ok) return { trouble: answer.trouble, name };
    await rememberPlayer(answer.value);
  } catch (error) {
    console.error('Login does not work', error);
    return { ...AWAY, name };
  }
  redirect('/account');
}

export async function logOut() {
  await forgetPlayer();
  redirect('/');
}

export async function newPassword(_: FormState, form: FormData): Promise<FormState> {
  const player = await currentPlayer();
  if (!player) redirect('/login');
  const [old, next] = [text(form, 'old'), text(form, 'password')];
  const answer = await players.changePassword(await database(), player, old, next, await visitorAddress());
  if (!answer.ok) return { trouble: answer.trouble };
  await rememberPlayer(player, answer.value);
  return { trouble: null, saved: true };
}

export async function removeAccount(_: FormState, form: FormData): Promise<FormState> {
  const player = await currentPlayer();
  if (!player) redirect('/login');
  const answer = await players.deleteAccount(await database(), player, text(form, 'password'), await visitorAddress());
  if (!answer.ok) return { trouble: answer.trouble };
  await forgetPlayer();
  redirect('/');
}
