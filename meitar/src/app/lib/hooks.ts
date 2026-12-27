import { useSyncExternalStore } from 'react';
import { syncStore } from './sync';
export const useSync = () => useSyncExternalStore(syncStore.subscribe, syncStore.get);
