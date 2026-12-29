import { z } from 'zod';
import type { AppInfo } from '../domain/command.ts';
import type { Command } from './registry.ts';

export function appInfoCommand(info: AppInfo): Command<Record<string, never>, AppInfo> {
  return {
    name: 'get_app_info',
    description: 'Returns the name and version of the application',
    input: z.strictObject({}) as Command<Record<string, never>, AppInfo>['input'],
    run: async () => info,
  };
}
