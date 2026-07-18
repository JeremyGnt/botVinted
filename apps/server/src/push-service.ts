import webpush from "web-push";
import type { AppConfig } from "./config";
import { logger } from "./logger";
import type { NotificationPayload, Repository } from "./repository";

export class PushService {
  private configured: boolean;

  constructor(private repository: Repository, private config: AppConfig) {
    this.configured = Boolean(config.vapidPublicKey && config.vapidPrivateKey);
    if (this.configured) webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
  }

  isConfigured(): boolean {
    return this.configured;
  }

  private absoluteUrl(path: string): string {
    if (/^https:\/\//i.test(path)) return path;
    return new URL(path, this.config.appUrl).toString();
  }

  private serialize(payload: NotificationPayload): string {
    return JSON.stringify({
      web_push: 8030,
      notification: {
        title: payload.title,
        body: payload.body,
        navigate: this.absoluteUrl(payload.navigate),
        icon: this.absoluteUrl(payload.icon),
        image: payload.image ? this.absoluteUrl(payload.image) : undefined,
        app_badge: String(payload.badge),
        tag: payload.tag,
        silent: false,
        data: { itemId: payload.itemId, navigate: this.absoluteUrl(payload.navigate) }
      }
    });
  }

  async sendToOwner(ownerId: string, payload: NotificationPayload): Promise<{ delivered: number; expired: number }> {
    if (!this.configured) return { delivered: 0, expired: 0 };
    const subscriptions = await this.repository.listPushSubscriptions(ownerId);
    let delivered = 0;
    let expired = 0;
    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          expirationTime: subscription.expirationTime,
          keys: subscription.keys
        }, this.serialize(payload), { TTL: 300, urgency: "high", topic: payload.tag.slice(0, 32) });
        delivered += 1;
      } catch (error) {
        const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        if (statusCode === 404 || statusCode === 410) {
          expired += 1;
          await this.repository.deletePushSubscription(ownerId, subscription.endpoint);
        } else {
          logger.warn("push_delivery_failed", { ownerId, statusCode, message: error instanceof Error ? error.message : "unknown" });
          throw error;
        }
      }
    }
    return { delivered, expired };
  }

  async deliverOutbox(limit = 20): Promise<void> {
    const jobs = await this.repository.claimNotifications(limit);
    for (const job of jobs) {
      try {
        await this.sendToOwner(job.ownerId, job.payload);
        await this.repository.completeNotification(job.id);
      } catch (error) {
        const statusCode = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        await this.repository.failNotification(job.id, statusCode >= 400 && statusCode < 500 && statusCode !== 429, error instanceof Error ? error.message : "Erreur push inconnue");
      }
    }
  }
}
