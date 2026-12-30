import { createContext, useContext, useEffect, useState } from 'react';
import type { CloudStatus } from '../../domain/cloud.ts';
import { call } from '../call.ts';

const Cloud = createContext<CloudStatus | null>(null);
export const CloudProvider = Cloud.Provider;

export const useCloud = () => useContext(Cloud);

/** The state of the copy in Google Drive, kept up to date by messages from the main process. */
export function useCloudStatus(): CloudStatus | null {
  const [status, setStatus] = useState<CloudStatus | null>(null);
  useEffect(() => {
    const stopListening = window.movieFinder.onCloudStatus(setStatus);
    void call<CloudStatus>('get_cloud_status').then((answer) => setStatus((known) => known ?? answer));
    return stopListening;
  }, []);
  return status;
}
