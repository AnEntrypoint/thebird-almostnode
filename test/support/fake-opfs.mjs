import { createStore } from '../../web/freddie/store.js';
import { memoryDirectory } from '../../web/freddie/memory-directory.js';

export const fakeDirectory = memoryDirectory;

export const fakeStore = (root = fakeDirectory()) => createStore(root);
