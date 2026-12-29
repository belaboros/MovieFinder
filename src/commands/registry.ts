import { z, type ZodType } from 'zod';
import type { Result } from '../domain/command.ts';

export interface Command<I, O> {
  name: string;
  description: string;
  input: ZodType<I>;
  run(input: I): Promise<O>;
}

// Commands with different inputs share one list, so the list itself cannot name them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyCommand = Command<any, unknown>;

export interface Registry {
  list(): Pick<AnyCommand, 'name' | 'description' | 'input'>[];
  invoke(name: string, input: unknown): Promise<Result>;
}

/** The only way to run an action on data. It checks the name and the input first. */
export function createRegistry(commands: AnyCommand[]): Registry {
  const byName = new Map<string, AnyCommand>();
  for (const command of commands) {
    if (byName.has(command.name)) throw new Error(`Duplicate command: ${command.name}`);
    byName.set(command.name, command);
  }

  return {
    list: () => commands.map(({ name, description, input }) => ({ name, description, input })),
    async invoke(name, input) {
      const command = byName.get(name);
      if (!command) return { ok: false, error: `Unknown command: ${name}` };
      const checked = command.input.safeParse(input);
      if (!checked.success) return { ok: false, error: z.prettifyError(checked.error) };
      try {
        return { ok: true, value: await command.run(checked.data) };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
