import crypto from 'crypto';

// SMS Service with Twilio integration (demo mode if credentials not provided)
export class SmsService {
  private accountSid: string | undefined;
  private authToken: string | undefined;
  private phoneNumber: string | undefined;
  private demoMode: boolean;

  constructor() {
    this.accountSid = process.env.TWILIO_ACCOUNT_SID;
    this.authToken = process.env.TWILIO_AUTH_TOKEN;
    this.phoneNumber = process.env.TWILIO_PHONE_NUMBER;
    this.demoMode = !this.accountSid || !this.authToken || !this.phoneNumber;
    
    if (this.demoMode) {
      console.warn('⚠️  SMS Service running in DEMO MODE - No Twilio credentials found');
      console.warn('   Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER to enable SMS');
    } else {
      console.log('✅ SMS Service initialized with Twilio');
    }
  }

  /**
   * Generate a random 4-digit PIN code
   */
  generatePinCode(): string {
    return Math.floor(1000 + Math.random() * 9000).toString();
  }

  /**
   * Hash a PIN code for secure storage
   */
  hashPinCode(pinCode: string): string {
    return crypto.createHash('sha256').update(pinCode).digest('hex');
  }

  /**
   * Verify a PIN code against its hash
   */
  verifyPinCode(pinCode: string, hash: string): boolean {
    return this.hashPinCode(pinCode) === hash;
  }

  /**
   * Send SMS verification code
   * @returns The PIN code in demo mode, null in production mode (sent via SMS)
   */
  async sendVerificationSms(phoneNumber: string, pinCode: string): Promise<{ success: boolean; demoPin?: string; error?: string }> {
    if (this.demoMode) {
      console.log(`📱 [DEMO SMS] Would send PIN ${pinCode} to ${phoneNumber}`);
      console.log(`   In production, this will use Twilio to send real SMS`);
      return { 
        success: true, 
        demoPin: pinCode // Return PIN in demo mode for testing
      };
    }

    try {
      // Real Twilio implementation
      const twilio = await import('twilio');
      const client = twilio.default(this.accountSid!, this.authToken!);
      
      await client.messages.create({
        body: `Вашият код за потвърждение в ХАПЧЕ е: ${pinCode}\n\nКодът е валиден 5 минути.`,
        from: this.phoneNumber!,
        to: phoneNumber
      });

      console.log(`✅ SMS sent to ${phoneNumber}`);
      return { success: true };
    } catch (error) {
      console.error('❌ Failed to send SMS:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Format phone number to E.164 format (+359...)
   */
  formatPhoneNumber(phone: string): string {
    // Remove all non-digit characters
    let cleaned = phone.replace(/\D/g, '');
    
    // Handle Bulgarian numbers
    if (cleaned.startsWith('0')) {
      cleaned = '359' + cleaned.substring(1);
    }
    
    // Add + prefix
    if (!cleaned.startsWith('+')) {
      cleaned = '+' + cleaned;
    }
    
    return cleaned;
  }

  /**
   * Validate phone number format
   */
  isValidPhoneNumber(phone: string): boolean {
    // E.164 format: +[country code][number] (7-15 digits total)
    return /^\+[1-9]\d{6,14}$/.test(phone);
  }
}

export const smsService = new SmsService();
