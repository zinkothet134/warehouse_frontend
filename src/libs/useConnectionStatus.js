import { useSyncExternalStore } from 'react';
import { connectionMonitor } from './connectionStatus';

export const useConnectionStatus = () => useSyncExternalStore(connectionMonitor.subscribe, connectionMonitor.getSnapshot);
