import type { CloudStatus, Loss, Side } from '../../domain/cloud.ts';
import { count } from '../texts.ts';

export const isWaiting = ({ waiting }: CloudStatus) => waiting.myData || waiting.movieData;

function when(time: string, now: Date): string {
  const at = new Date(time);
  const clock = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  if (at.toDateString() === now.toDateString()) return `today at ${clock}`;
  return `on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${clock}`;
}

/** One line about where the user's data is. */
export function cloudText(status: CloudStatus, now: Date): string {
  if (status.connection === 'none') return 'Your lists are only on this Mac';
  if (status.running) return 'Synchronizing with Google Drive';
  if (isWaiting(status)) return 'Not in Google Drive yet';
  return status.lastSynchronized ? `Synchronized ${when(status.lastSynchronized, now)}` : 'Not synchronized yet';
}

const PLACE: Record<Side, string> = { drive: 'in Google Drive', mac: 'on this Mac' };

/** What replacing a side would destroy, or nothing. */
export function lossText(side: Side, loss: Loss): string | null {
  if (loss.unreadable) return `The copy ${PLACE[side]} is damaged. What it held cannot be shown, and will be replaced.`;
  const parts = [loss.titles > 0 && count(loss.titles, 'newer change') + ' to your lists', loss.preferences && 'newer preferences'];
  const text = parts.filter(Boolean).join(' and ');
  return text && `There are ${text} ${PLACE[side]}. They will be lost.`.replace('are 1 ', 'is 1 ').replace('They will', loss.titles === 1 && !loss.preferences ? 'It will' : 'They will');
}
