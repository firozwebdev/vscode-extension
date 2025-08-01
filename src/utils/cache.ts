import { CacheEntry } from '../types';
import * as crypto from 'crypto';

export class CompletionCache {
  private cache: Map<string, CacheEntry> = new Map();
  private maxSize: number;
  private hitCount: number = 0;
  private missCount: number = 0;

  constructor(maxSize: number = 100) {
    this.maxSize = maxSize;
  }

  generateKey(prompt: string, model: string, temperature: number, maxTokens: number): string {
    const data = `${prompt}:${model}:${temperature}:${maxTokens}`;
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  get(key: string): string | undefined {
    const entry = this.cache.get(key);
    if (entry) {
      entry.hits++;
      entry.timestamp = Date.now(); // Update timestamp for LRU
      this.hitCount++;
      return entry.value;
    }
    this.missCount++;
    return undefined;
  }

  set(key: string, value: string, model: string): void {
    // Remove oldest entries if cache is full
    if (this.cache.size >= this.maxSize) {
      this.evictOldest();
    }

    const entry: CacheEntry = {
      key,
      value,
      timestamp: Date.now(),
      model,
      hits: 0
    };

    this.cache.set(key, entry);
  }

  private evictOldest(): void {
    let oldestKey: string | undefined;
    let oldestTime = Date.now();

    for (const [key, entry] of this.cache.entries()) {
      if (entry.timestamp < oldestTime) {
        oldestTime = entry.timestamp;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
    }
  }

  clear(): void {
    this.cache.clear();
    this.hitCount = 0;
    this.missCount = 0;
  }

  getStats() {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hitCount: this.hitCount,
      missCount: this.missCount,
      hitRate: this.hitCount / (this.hitCount + this.missCount) || 0
    };
  }

  // Clean up entries older than specified time (in milliseconds)
  cleanup(maxAge: number = 24 * 60 * 60 * 1000): void { // Default: 24 hours
    const now = Date.now();
    const keysToDelete: string[] = [];

    for (const [key, entry] of this.cache.entries()) {
      if (now - entry.timestamp > maxAge) {
        keysToDelete.push(key);
      }
    }

    keysToDelete.forEach(key => this.cache.delete(key));
  }

  // Get cache entries by model
  getEntriesByModel(model: string): CacheEntry[] {
    return Array.from(this.cache.values()).filter(entry => entry.model === model);
  }

  // Remove all entries for a specific model
  clearModel(model: string): void {
    const keysToDelete: string[] = [];
    for (const [key, entry] of this.cache.entries()) {
      if (entry.model === model) {
        keysToDelete.push(key);
      }
    }
    keysToDelete.forEach(key => this.cache.delete(key));
  }
}
