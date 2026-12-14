import { installRuntime } from '@freddie/freddie-runtime/runtime';
import { createThebirdRuntime } from './runtime-thebird.js';

installRuntime(createThebirdRuntime());
