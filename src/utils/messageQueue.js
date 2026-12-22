/**
 * MessageQueue - Gerenciador de fila de mensagens para evitar spam e limites de taxa
 * Refatorado para usar um Worker Pool assíncrono e evitar travamentos de Head-of-Line Blocking.
 */
class MessageQueue {
    constructor(maxWorkers = 4, batchSize = 10, messagesPerBatch = 2) {
        this.queue = [];
        this.maxWorkers = maxWorkers;
        this.batchSize = batchSize;
        this.messagesPerBatch = messagesPerBatch;
        this.activeWorkers = 0;
        this.isProcessing = true;
        this.errorHandler = null;
        // Serialização por chat: mensagens do mesmo chat (grupo/PV) são
        // processadas em ordem, uma por vez. Sem isso, dois comandos do
        // mesmo grupo rodavam em paralelo (worker pool) e o save mais
        // recente de groupData sobrescrevia as mutações do outro.
        this.chatLocks = new Set();
        this.stats = {
            totalProcessed: 0,
            totalErrors: 0,
            currentQueueLength: 0,
            startTime: Date.now(),
            batchesProcessed: 0,
            avgBatchTime: 0
        };
        this.idCounter = 0;
    }

    setErrorHandler(handler) {
        this.errorHandler = handler;
    }

    async add(message, processor) {
        return new Promise((resolve, reject) => {
            this.queue.push({
                message,
                processor,
                resolve,
                reject,
                timestamp: Date.now(),
                id: `msg_${++this.idCounter}_${Date.now()}`
            });
            
            this.stats.currentQueueLength = this.queue.length;
            
            this.processQueue();
        });
    }

    startProcessing() {
        this.isProcessing = true;
        this.processQueue();
    }

    stopProcessing() {
        this.isProcessing = false;
    }

    resume() {
        this.startProcessing();
    }

    pause() {
        this.stopProcessing();
    }

    processQueue() {
        while (this.isProcessing && this.activeWorkers < this.maxWorkers) {
            const index = this.queue.findIndex(({ message }) =>
                !this.chatLocks.has(message?.key?.remoteJid));
            if (index === -1) return;

            const [item] = this.queue.splice(index, 1);
            const chatKey = item.message?.key?.remoteJid;
            if (chatKey) this.chatLocks.add(chatKey);
            this.activeWorkers++;
            this.stats.currentQueueLength = this.queue.length;
            void this.runWorker(item, chatKey);
        }
    }

    async runWorker(item, chatKey) {
        const startTime = Date.now();
        try {
            const result = await item.processor(item.message);
            this.stats.totalProcessed++;
            item.resolve(result);
        } catch (error) {
            this.stats.totalErrors++;
            try {
                await this.handleProcessingError(item, error);
            } finally {
                item.reject(error);
            }
        } finally {
            const duration = Date.now() - startTime;
            this.stats.batchesProcessed++;
            this.stats.avgBatchTime +=
                (duration - this.stats.avgBatchTime) / this.stats.batchesProcessed;
            if (chatKey) this.chatLocks.delete(chatKey);
            this.activeWorkers--;
            this.processQueue();
        }
    }

    async handleProcessingError(item, error) {
        console.error(`❌ Queue processing error for message ${item.id}:`, error.message);
        
        if (this.errorHandler) {
            try {
                await this.errorHandler(item, error);
            } catch (handlerError) {
                console.error('❌ Error handler failed:', handlerError.message);
            }
        }
    }

    async shutdown() {
        this.stopProcessing();
        await new Promise(resolve => setTimeout(resolve, 500));
        return true;
    }

    getStatus() {
        const uptime = Date.now() - this.stats.startTime;
        return {
            queueLength: this.queue.length,
            batchSize: this.batchSize,
            messagesPerBatch: this.messagesPerBatch,
            isProcessing: this.isProcessing,
            activeWorkers: this.activeWorkers,
            maxWorkers: this.maxWorkers,
            totalProcessed: this.stats.totalProcessed,
            totalErrors: this.stats.totalErrors,
            avgBatchTime: Math.round(this.stats.avgBatchTime),
            uptime: uptime,
            throughput: this.stats.totalProcessed > 0 ?
                (this.stats.totalProcessed / (uptime / 1000)).toFixed(2) : 0,
            errorRate: (this.stats.totalProcessed + this.stats.totalErrors) > 0 ?
                ((this.stats.totalErrors / (this.stats.totalProcessed + this.stats.totalErrors)) * 100).toFixed(2) : 0
        };
    }
}

export default MessageQueue;
