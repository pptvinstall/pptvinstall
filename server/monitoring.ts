import { readFileSync } from 'fs';
import { totalmem } from 'os';
import { logger } from './services/loggingService';
import { storage } from './storage';
import { db } from './db';
import { sql } from 'drizzle-orm';
import { getSmtpAuthenticationState, type SmtpAuthenticationStatus } from "./outbound";

export interface SystemHealth {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  database: boolean;
  email: boolean;
  emailConfigured: boolean;
  emailAuthentication: SmtpAuthenticationStatus;
  emailCheckedAt: string | null;
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  responseTime: number;
  activeBookings: number;
  lastBookingTime?: string;
}

export interface LaunchModeConfig {
  isLaunchMode: boolean;
  testModeDisabled: boolean;
  backupsEnabled: boolean;
  alertsEnabled: boolean;
  realTimeMonitoring: boolean;
  debugLogging: boolean;
}

function readPositiveNumber(path: string): number | null {
  try {
    const raw = readFileSync(path, 'utf8').trim();
    if (!raw || raw === 'max') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function getMemoryPressure() {
  const processMemory = process.memoryUsage();

  // Render and most modern Linux hosts use cgroup v2. Those values represent
  // the actual container budget, which is the signal that matters for OOM risk.
  let usedBytes = readPositiveNumber('/sys/fs/cgroup/memory.current');
  let totalBytes = readPositiveNumber('/sys/fs/cgroup/memory.max');

  // Keep compatibility with cgroup v1 hosts.
  if (!usedBytes || !totalBytes) {
    usedBytes = readPositiveNumber('/sys/fs/cgroup/memory/memory.usage_in_bytes');
    totalBytes = readPositiveNumber('/sys/fs/cgroup/memory/memory.limit_in_bytes');
  }

  // Local development and non-container hosts do not expose a cgroup limit.
  // In that case use process RSS against host memory. RSS is intentionally used
  // instead of heapUsed/heapTotal: V8 normally runs near the top of its currently
  // allocated heap and grows/GCs it dynamically, so heap occupancy is not a
  // reliable system-memory pressure signal.
  if (!usedBytes || !totalBytes || totalBytes <= usedBytes) {
    usedBytes = processMemory.rss;
    totalBytes = totalmem();
  }

  const used = Math.max(1, Math.round(usedBytes / 1024 / 1024));
  const total = Math.max(used, Math.round(totalBytes / 1024 / 1024));
  const percentage = Math.min(100, Math.round((usedBytes / totalBytes) * 100));

  return { used, total, percentage };
}

export class MonitoringService {
  private startTime: number;
  private launchConfig: LaunchModeConfig;

  constructor() {
    this.startTime = Date.now();
    this.launchConfig = {
      isLaunchMode: process.env.LAUNCH_MODE === 'true',
      testModeDisabled: process.env.DISABLE_TEST_MODE === 'true',
      backupsEnabled: process.env.ENABLE_BACKUPS === 'true',
      alertsEnabled: process.env.ENABLE_ALERTS === 'true',
      realTimeMonitoring: process.env.REAL_TIME_MONITORING === 'true',
      debugLogging: process.env.DEBUG_LOGGING !== 'false'
    };

    if (this.launchConfig.isLaunchMode) {
      logger.info('🚀 LAUNCH MODE ACTIVATED', this.launchConfig);
      this.startHealthMonitoring();
    }
  }

  async getSystemHealth(): Promise<SystemHealth> {
    const startTime = Date.now();
    
    // Test database connectivity with a lightweight round-trip query
    let databaseHealthy = false;
    try {
      await db.execute(sql`SELECT 1`);
      databaseHealthy = true;
    } catch (error) {
      logger.error('Database health check failed:', error as Error);
    }

    // Passive health read: configured credentials are not proof that Gmail
    // accepts the login. Verification is done only by a deliberate admin test
    // or a real outbound email, never from a public health request.
    const smtp = getSmtpAuthenticationState();
    const emailHealthy = smtp.configured && smtp.status === "connected";

    // Measure actual container/process memory pressure. Using V8 heap occupancy
    // here causes false degraded states because heapTotal expands dynamically.
    const memory = getMemoryPressure();

    // Get active bookings count
    let activeBookings = 0;
    let lastBookingTime: string | undefined;
    try {
      const bookings = await storage.getAllBookings();
      activeBookings = bookings.filter(b => b.status === 'active').length;
      if (bookings.length > 0) {
        const sortedBookings = bookings.sort((a, b) => 
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
        lastBookingTime = sortedBookings[0].createdAt;
      }
    } catch (error) {
      logger.error('Failed to get booking statistics:', error as Error);
    }

    const responseTime = Date.now() - startTime;
    const uptime = Math.round((Date.now() - this.startTime) / 1000);

    // Determine overall health status
    let status: SystemHealth['status'] = 'healthy';
    if (!databaseHealthy) {
      status = 'unhealthy';
    } else if ((!emailHealthy && smtp.status !== "suppressed") || memory.percentage > 90 || responseTime > 2000) {
      status = 'degraded';
    }

    return {
      status,
      timestamp: new Date().toISOString(),
      uptime,
      database: databaseHealthy,
      email: emailHealthy,
      emailConfigured: smtp.configured,
      emailAuthentication: smtp.status,
      emailCheckedAt: smtp.checkedAt,
      memory,
      responseTime,
      activeBookings,
      lastBookingTime
    };
  }

  private async startHealthMonitoring() {
    const interval = 30000; // 30 seconds
    
    setInterval(async () => {
      try {
        const health = await this.getSystemHealth();
        
        if (health.status === 'unhealthy') {
          await this.sendAlert('CRITICAL', 'System unhealthy', health);
        } else if (health.status === 'degraded') {
          await this.sendAlert('WARNING', 'System degraded', health);
        }

        if (this.launchConfig.realTimeMonitoring) {
          logger.info('Health check:', {
            status: health.status,
            uptime: health.uptime,
            memory: health.memory.percentage,
            responseTime: health.responseTime,
            activeBookings: health.activeBookings
          });
        }
      } catch (error) {
        logger.error('Health monitoring error:', error as Error);
        await this.sendAlert('CRITICAL', 'Health monitoring failed', { error: (error as Error).message });
      }
    }, interval);
  }

  private async sendAlert(level: 'INFO' | 'WARNING' | 'CRITICAL', message: string, data: any) {
    if (!this.launchConfig.alertsEnabled) return;

    const alert = {
      level,
      message,
      data,
      timestamp: new Date().toISOString(),
      system: 'Picture Perfect TV Install'
    };

    logger.error(`🚨 ${level} ALERT: ${message}`, new Error(JSON.stringify(alert)));

    // In production, this would send to external monitoring services
    // For now, we log extensively for admin visibility
    if (level === 'CRITICAL') {
      console.error('🚨 CRITICAL SYSTEM ALERT 🚨');
      console.error(JSON.stringify(alert, null, 2));
    }
  }

  async logBookingEvent(booking: any, event: 'created' | 'updated' | 'cancelled') {
    if (!this.launchConfig.isLaunchMode) return;

    const eventData = {
      bookingId: booking.id,
      event,
      timestamp: new Date().toISOString(),
      customerEmail: booking.email,
      serviceType: booking.serviceType,
      amount: booking.pricingTotal,
      isTestMode: booking.isTestMode || false
    };

    logger.info(`Booking ${event}:`, eventData);

    // Track conversion metrics
    if (event === 'created' && !booking.isTestMode) {
      logger.info('🎯 Live booking conversion tracked', {
        source: 'organic',
        value: booking.pricingTotal,
        location: `${booking.city}, ${booking.state}`
      });
    }
  }

  getLaunchConfig(): LaunchModeConfig {
    return { ...this.launchConfig };
  }

  async enableLaunchMode() {
    this.launchConfig.isLaunchMode = true;
    this.launchConfig.testModeDisabled = true;
    this.launchConfig.backupsEnabled = true;
    this.launchConfig.alertsEnabled = true;
    this.launchConfig.realTimeMonitoring = true;

    logger.info('🚀 LAUNCH MODE ENABLED', this.launchConfig);
    this.startHealthMonitoring();
  }
}

export const monitoring = new MonitoringService();
