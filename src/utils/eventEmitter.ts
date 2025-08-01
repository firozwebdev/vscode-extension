import { EventEmitter as IEventEmitter, EventCallback, ExtensionEvents } from '../types';

export class EventEmitter implements IEventEmitter {
  private listeners: Map<string, EventCallback[]> = new Map();

  on<K extends keyof ExtensionEvents>(event: K, callback: EventCallback<ExtensionEvents[K]>): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event)!.push(callback);
  }

  off<K extends keyof ExtensionEvents>(event: K, callback: EventCallback<ExtensionEvents[K]>): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    }
  }

  emit<K extends keyof ExtensionEvents>(event: K, data: ExtensionEvents[K]): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error(`Error in event callback for ${event}:`, error);
        }
      });
    }
  }

  removeAllListeners(event?: keyof ExtensionEvents): void {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
  }

  listenerCount(event: keyof ExtensionEvents): number {
    return this.listeners.get(event)?.length || 0;
  }
}
