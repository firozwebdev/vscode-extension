// Performance optimization utilities

export class PerformanceMonitor {
  private metrics: Map<string, number[]> = new Map();
  private startTimes: Map<string, number> = new Map();

  startTimer(operation: string): void {
    this.startTimes.set(operation, Date.now());
  }

  endTimer(operation: string): number {
    const startTime = this.startTimes.get(operation);
    if (!startTime) {
      return 0;
    }

    const duration = Date.now() - startTime;
    this.startTimes.delete(operation);

    // Store metric
    if (!this.metrics.has(operation)) {
      this.metrics.set(operation, []);
    }
    
    const operationMetrics = this.metrics.get(operation)!;
    operationMetrics.push(duration);
    
    // Keep only last 100 measurements
    if (operationMetrics.length > 100) {
      operationMetrics.shift();
    }

    return duration;
  }

  getAverageTime(operation: string): number {
    const metrics = this.metrics.get(operation);
    if (!metrics || metrics.length === 0) {
      return 0;
    }

    return metrics.reduce((sum, time) => sum + time, 0) / metrics.length;
  }

  getMetrics(operation: string): { avg: number; min: number; max: number; count: number } {
    const metrics = this.metrics.get(operation);
    if (!metrics || metrics.length === 0) {
      return { avg: 0, min: 0, max: 0, count: 0 };
    }

    return {
      avg: this.getAverageTime(operation),
      min: Math.min(...metrics),
      max: Math.max(...metrics),
      count: metrics.length
    };
  }

  getAllMetrics(): { [operation: string]: { avg: number; min: number; max: number; count: number } } {
    const result: any = {};
    for (const operation of this.metrics.keys()) {
      result[operation] = this.getMetrics(operation);
    }
    return result;
  }

  clear(): void {
    this.metrics.clear();
    this.startTimes.clear();
  }
}

export class Debouncer {
  private timers: Map<string, NodeJS.Timeout> = new Map();

  debounce<T extends (...args: any[]) => any>(
    key: string,
    fn: T,
    delay: number
  ): (...args: Parameters<T>) => void {
    return (...args: Parameters<T>) => {
      const existingTimer = this.timers.get(key);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      const timer = setTimeout(() => {
        this.timers.delete(key);
        fn(...args);
      }, delay);

      this.timers.set(key, timer);
    };
  }

  cancel(key: string): void {
    const timer = this.timers.get(key);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  dispose(): void {
    this.cancelAll();
  }
}

export class Throttler {
  private lastExecution: Map<string, number> = new Map();

  throttle<T extends (...args: any[]) => any>(
    key: string,
    fn: T,
    delay: number
  ): (...args: Parameters<T>) => void {
    return (...args: Parameters<T>) => {
      const now = Date.now();
      const lastTime = this.lastExecution.get(key) || 0;

      if (now - lastTime >= delay) {
        this.lastExecution.set(key, now);
        fn(...args);
      }
    };
  }

  clear(): void {
    this.lastExecution.clear();
  }
}

export class RequestQueue {
  private queue: Array<() => Promise<any>> = [];
  private processing: boolean = false;
  private maxConcurrent: number;
  private currentlyProcessing: number = 0;

  constructor(maxConcurrent: number = 3) {
    this.maxConcurrent = maxConcurrent;
  }

  async add<T>(request: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.queue.push(async () => {
        try {
          const result = await request();
          resolve(result);
        } catch (error) {
          reject(error);
        }
      });

      this.processQueue();
    });
  }

  private async processQueue(): Promise<void> {
    if (this.currentlyProcessing >= this.maxConcurrent || this.queue.length === 0) {
      return;
    }

    this.currentlyProcessing++;
    const request = this.queue.shift();

    if (request) {
      try {
        await request();
      } catch (error) {
        console.error('Request queue error:', error);
      } finally {
        this.currentlyProcessing--;
        this.processQueue(); // Process next item
      }
    }
  }

  getQueueLength(): number {
    return this.queue.length;
  }

  clear(): void {
    this.queue = [];
  }
}

export class MemoryManager {
  private memoryUsage: Map<string, number> = new Map();

  trackMemory(key: string, sizeInBytes: number): void {
    this.memoryUsage.set(key, sizeInBytes);
  }

  releaseMemory(key: string): void {
    this.memoryUsage.delete(key);
  }

  getTotalMemoryUsage(): number {
    return Array.from(this.memoryUsage.values()).reduce((sum, size) => sum + size, 0);
  }

  getMemoryUsageByKey(): { [key: string]: number } {
    return Object.fromEntries(this.memoryUsage);
  }

  cleanup(maxMemoryMB: number = 100): void {
    const maxBytes = maxMemoryMB * 1024 * 1024;
    const totalUsage = this.getTotalMemoryUsage();

    if (totalUsage > maxBytes) {
      // Sort by size and remove largest items first
      const sortedEntries = Array.from(this.memoryUsage.entries())
        .sort((a, b) => b[1] - a[1]);

      let currentUsage = totalUsage;
      for (const [key, size] of sortedEntries) {
        if (currentUsage <= maxBytes) {
          break;
        }
        this.memoryUsage.delete(key);
        currentUsage -= size;
      }
    }
  }

  clear(): void {
    this.memoryUsage.clear();
  }
}

export class BatchProcessor<T, R> {
  private batch: T[] = [];
  private batchSize: number;
  private batchTimeout: number;
  private processor: (items: T[]) => Promise<R[]>;
  private timer?: NodeJS.Timeout;
  private resolvers: Array<(value: R) => void> = [];
  private rejectors: Array<(error: any) => void> = [];

  constructor(
    processor: (items: T[]) => Promise<R[]>,
    batchSize: number = 10,
    batchTimeout: number = 1000
  ) {
    this.processor = processor;
    this.batchSize = batchSize;
    this.batchTimeout = batchTimeout;
  }

  async add(item: T): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      this.batch.push(item);
      this.resolvers.push(resolve);
      this.rejectors.push(reject);

      if (this.batch.length >= this.batchSize) {
        this.processBatch();
      } else if (!this.timer) {
        this.timer = setTimeout(() => this.processBatch(), this.batchTimeout);
      }
    });
  }

  private async processBatch(): Promise<void> {
    if (this.batch.length === 0) {
      return;
    }

    const currentBatch = [...this.batch];
    const currentResolvers = [...this.resolvers];
    const currentRejectors = [...this.rejectors];

    // Clear current batch
    this.batch = [];
    this.resolvers = [];
    this.rejectors = [];

    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }

    try {
      const results = await this.processor(currentBatch);
      
      if (results.length !== currentBatch.length) {
        throw new Error('Processor returned incorrect number of results');
      }

      results.forEach((result, index) => {
        currentResolvers[index](result);
      });
    } catch (error) {
      currentRejectors.forEach(reject => reject(error));
    }
  }

  async flush(): Promise<void> {
    if (this.batch.length > 0) {
      await this.processBatch();
    }
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.batch = [];
    this.resolvers = [];
    this.rejectors = [];
  }
}

// Global performance monitor instance
export const performanceMonitor = new PerformanceMonitor();
