import { removeTemporaryFolders } from './temp-folder.ts';

// Vitest ends its workers without the "exit" event that would remove the folders.
afterAll(removeTemporaryFolders);
