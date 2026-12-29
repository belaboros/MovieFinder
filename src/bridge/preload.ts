import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { CHANNEL, type MovieFinderBridge, type ViewAction } from './contract.ts';

const bridge: MovieFinderBridge = {
  invoke: (name, input) => ipcRenderer.invoke(CHANNEL.invoke, name, input),
  onViewAction(listener) {
    const handler = (_event: IpcRendererEvent, action: ViewAction) => listener(action);
    ipcRenderer.on(CHANNEL.viewAction, handler);
    return () => ipcRenderer.removeListener(CHANNEL.viewAction, handler);
  },
  reportView: (state) => ipcRenderer.send(CHANNEL.viewState, state),
};

contextBridge.exposeInMainWorld('movieFinder', bridge);
