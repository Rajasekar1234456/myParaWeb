/**
 * Google Analytics utility
 * Provides a centralized way to track events and page views
 */

declare global {
  interface Window {
    gtag?: (
      command: 'config' | 'event' | 'js' | 'set',
      targetId: string | Date,
      config?: Record<string, any>
    ) => void;
    dataLayer?: any[];
  }
}

class Analytics {
  private isEnabled: boolean;
  private measurementId: string | null;

  constructor() {
    this.measurementId = import.meta.env.VITE_GOOGLE_ANALYTICS_ID || null;
    this.isEnabled =
      import.meta.env.VITE_ENABLE_GOOGLE_ANALYTICS === 'true' &&
      !!this.measurementId;
  }

  /**
   * Initialize Google Analytics
   * Should be called once when the app loads
   */
  initialize(): void {
    if (!this.isEnabled) {
      return;
    }

    // Load Google Analytics script
    const script1 = document.createElement('script');
    script1.async = true;
    script1.src = `https://www.googletagmanager.com/gtag/js?id=${this.measurementId}`;
    document.head.appendChild(script1);

    // Initialize dataLayer and gtag
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () {
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', this.measurementId!, {
      page_path: window.location.pathname,
    });
  }

  /**
   * Track a page view
   */
  trackPageView(path: string, title?: string): void {
    if (!this.isEnabled || !window.gtag) {
      return;
    }

    window.gtag('config', this.measurementId!, {
      page_path: path,
      page_title: title,
    });
  }

  /**
   * Track a custom event
   */
  trackEvent(
    eventName: string,
    eventParams?: {
      event_category?: string;
      event_label?: string;
      value?: number;
      [key: string]: any;
    }
  ): void {
    if (!this.isEnabled || !window.gtag) {
      return;
    }

    window.gtag('event', eventName, {
      event_category: eventParams?.event_category || 'engagement',
      event_label: eventParams?.event_label,
      value: eventParams?.value,
      ...eventParams,
    });
  }

  /**
   * Check if analytics is enabled
   */
  getEnabled(): boolean {
    return this.isEnabled;
  }
}

// Export singleton instance
export const analytics = new Analytics();

