import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { CHANNEL, type MovieFinderBridge } from './contract.ts';

function listen<T>(channel: string, listener: (message: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, message: T) => listener(message);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const bridge: MovieFinderBridge = {
  invoke: (name, input) => ipcRenderer.invoke(CHANNEL.invoke, name, input),
  onViewAction: (listener) => listen(CHANNEL.viewAction, listener),
  onSyncStatus: (listener) => listen(CHANNEL.syncStatus, listener),
  onCloudStatus: (listener) => listen(CHANNEL.cloudStatus, listener),
  onLeaving: (listener) => listen(CHANNEL.leaving, listener),
  answerLeaving: (answer) => ipcRenderer.send(CHANNEL.leavingAnswer, answer),
  reportView: (state) => ipcRenderer.send(CHANNEL.viewState, state),
};

contextBridge.exposeInMainWorld('movieFinder', bridge);
