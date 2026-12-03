import { relations } from "drizzle-orm";
import {
	index,
	integer,
	sqliteTable,
	text,
	unique,
} from "drizzle-orm/sqlite-core";
import { LAENDER } from "../lib/laender.ts";

export const jpa = sqliteTable("jpa", {
	id: text("id").primaryKey(),
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	websiteUrl: text("website_url"),
	scrapeUrl: text("scrape_url"),
	scrapeSelector: text("scrape_selector"),
	land: text("land", { enum: LAENDER }),
	notificationsDisabled: integer("notifications_disabled", {
		mode: "boolean",
	})
		.notNull()
		.default(false),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const scrapeState = sqliteTable("scrape_state", {
	jpaId: text("jpa_id")
		.primaryKey()
		.references(() => jpa.id, { onDelete: "cascade" }),
	contentHash: text("content_hash"),
	lastCheckedAt: integer("last_checked_at", { mode: "timestamp_ms" }).notNull(),
	lastChangedAt: integer("last_changed_at", { mode: "timestamp_ms" }),
	lastMatchedAt: integer("last_matched_at", { mode: "timestamp_ms" }),
	errorCount: integer("error_count").notNull().default(0),
	lastError: text("last_error"),
});

export const legacyNtfySubscription = sqliteTable(
	"subscription",
	{
		id: text("id").primaryKey(),
		deviceId: text("device_id").notNull(),
		jpaId: text("jpa_id")
			.notNull()
			.references(() => jpa.id, { onDelete: "cascade" }),
		ntfyTopic: text("ntfy_topic").notNull().unique(),
		setupCompletedAt: integer("setup_completed_at", {
			mode: "timestamp_ms",
		}),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [
		index("subscription_deviceId_idx").on(table.deviceId),
		index("subscription_jpaId_idx").on(table.jpaId),
	],
);

export const subscriber = sqliteTable("subscriber", {
	id: text("id").primaryKey(),
	email: text("email").notNull().unique(),
	manageToken: text("manage_token").notNull().unique(),
	/**
	 * Separate from `manageToken` on purpose. The List-Unsubscribe header hands
	 * this URL to Gmail and to every scanner in between, so the credential we
	 * publish must only be able to unsubscribe — not read the address or alter
	 * subscriptions the way the manage token can.
	 */
	unsubscribeToken: text("unsubscribe_token").notNull().unique(),
	confirmToken: text("confirm_token").unique(),
	confirmExpiresAt: integer("confirm_expires_at", { mode: "timestamp_ms" }),
	confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
	consentIp: text("consent_ip"),
	consentAt: integer("consent_at", { mode: "timestamp_ms" }),
	bouncedAt: integer("bounced_at", { mode: "timestamp_ms" }),
	unsubscribedAt: integer("unsubscribed_at", { mode: "timestamp_ms" }),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const emailSubscription = sqliteTable(
	"email_subscription",
	{
		id: text("id").primaryKey(),
		subscriberId: text("subscriber_id")
			.notNull()
			.references(() => subscriber.id, { onDelete: "cascade" }),
		jpaId: text("jpa_id")
			.notNull()
			.references(() => jpa.id, { onDelete: "cascade" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [
		unique("email_subscription_subscriber_jpa_unq").on(
			table.subscriberId,
			table.jpaId,
		),
		index("email_subscription_jpaId_idx").on(table.jpaId),
	],
);

export const notificationLog = sqliteTable("notification_log", {
	id: text("id").primaryKey(),
	jpaId: text("jpa_id").references(() => jpa.id),
	sentAt: integer("sent_at", { mode: "timestamp_ms" }).notNull(),
	subscriberCount: integer("subscriber_count"),
});

const MAIL_STATUSES = ["pending", "sent", "failed", "skipped"] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];

/**
 * `results` belongs to a release; the others are transactional mail for one
 * subscriber and carry no release. Every mail is rendered at send time from
 * the subscriber's current state, so a retry never sends a stale token.
 */
const MAIL_KINDS = ["results", "confirm", "welcome", "manage-link"] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

export const mailOutbox = sqliteTable(
	"mail_outbox",
	{
		id: text("id").primaryKey(),
		kind: text("kind", { enum: MAIL_KINDS }).notNull().default("results"),
		releaseId: text("release_id").references(() => notificationLog.id, {
			onDelete: "cascade",
		}),
		subscriberId: text("subscriber_id")
			.notNull()
			.references(() => subscriber.id, { onDelete: "cascade" }),
		status: text("status", { enum: MAIL_STATUSES })
			.notNull()
			.default("pending"),
		attempts: integer("attempts").notNull().default(0),
		nextAttemptAt: integer("next_attempt_at", {
			mode: "timestamp_ms",
		}).notNull(),
		lastError: text("last_error"),
		sentAt: integer("sent_at", { mode: "timestamp_ms" }),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [
		unique("mail_outbox_release_subscriber_unq").on(
			table.releaseId,
			table.subscriberId,
		),
		index("mail_outbox_status_next_attempt_idx").on(
			table.status,
			table.nextAttemptAt,
		),
	],
);

export const adminSession = sqliteTable("admin_session", {
	id: text("id").primaryKey(),
	token: text("token").notNull().unique(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const jpaRelations = relations(jpa, ({ many }) => ({
	emailSubscriptions: many(emailSubscription),
	notificationLogs: many(notificationLog),
}));

export const subscriberRelations = relations(subscriber, ({ many }) => ({
	emailSubscriptions: many(emailSubscription),
}));

export const emailSubscriptionRelations = relations(
	emailSubscription,
	({ one }) => ({
		subscriber: one(subscriber, {
			fields: [emailSubscription.subscriberId],
			references: [subscriber.id],
		}),
		jpa: one(jpa, {
			fields: [emailSubscription.jpaId],
			references: [jpa.id],
		}),
	}),
);

export const notificationLogRelations = relations(
	notificationLog,
	({ one }) => ({
		jpa: one(jpa, {
			fields: [notificationLog.jpaId],
			references: [jpa.id],
		}),
	}),
);

export const schema = {
	jpa,
	legacyNtfySubscription,
	subscriber,
	emailSubscription,
	notificationLog,
	mailOutbox,
	adminSession,
	scrapeState,
};
