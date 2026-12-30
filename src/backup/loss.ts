import type { Loss } from '../domain/cloud.ts';
import { newerThan, type MyData } from '../domain/my-data.ts';

export const NOTHING: Loss = { titles: 0, preferences: false, unreadable: false };

/** What is lost when `replaced` gets the content of `by`. */
export const lossOf = (replaced: MyData, by: MyData): Loss => ({ ...newerThan(replaced, by), unreadable: false });

/** Something can become newer while the user reads the warning. */
export const isApproved = (loss: Loss, approved: Loss) =>
  loss.titles <= approved.titles && (approved.preferences || !loss.preferences) && (approved.unreadable || !loss.unreadable);
