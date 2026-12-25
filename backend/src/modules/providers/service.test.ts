import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Mock Supabase client with table-aware mocking
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        })),
      })),
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: { id: 'doc_123' }, error: null })),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
      order: vi.fn(() => ({
        order: vi.fn(() => Promise.resolve({ data: [], error: null })),
      })),
    };

    if (tableName === 'provider_profiles') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({
            data: { id: 'provider_123', user_id: 'user_123', business_name: 'Test Business', verification_status: 'unverified' },
            error: null,
          })),
        })),
      }));
    }

    if (tableName === 'users') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({
            data: { id: 'user_123', email: 'test@example.com' },
            error: null,
          })),
        })),
      }));
    }

    if (tableName === 'provider_payment_accounts') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        })),
      }));
      base.insert = vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({
            data: { id: 'pay_123', paydunya_account_id: null },
            error: null,
          })),
        })),
      }));
    }

    if (tableName === 'provider_verification_documents') {
      base.insert = vi.fn(() => ({
        select: vi.fn(() => Promise.resolve({ data: [{ id: 'doc_1' }], error: null })),
      }));
    }

    return base;
  }),
  auth: {
    admin: {
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Providers Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getProviderProfile', () => {
    it('should return provider profile with user and payment account', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: {
                id: 'provider_123',
                user_id: 'user_123',
                business_name: 'Test Business',
                verification_status: 'verified',
                user: { id: 'user_123', email: 'test@example.com', role: 'provider' },
                payment_account: { id: 'pay_123', account_type: 'paydunya' },
              },
              error: null,
            })),
          })),
        })),
      } as any);

      const { getProviderProfile } = await import('./service.js');
      const result = await getProviderProfile('user_123', 'token');

      expect(result.id).toBe('provider_123');
      expect(result.business_name).toBe('Test Business');
    });

    it('should throw NotFoundError when provider does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116' } })),
          })),
        })),
      } as any);

      const { getProviderProfile } = await import('./service.js');
      await expect(getProviderProfile('nonexistent', 'token')).rejects.toThrow(
        'Provider profile'
      );
    });
  });

  describe('updateProviderProfile', () => {
    it('should update provider profile fields', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({
                data: { id: 'provider_123', business_name: 'Updated Business' },
                error: null,
              })),
            })),
          })),
        })),
      } as any);

      const { updateProviderProfile } = await import('./service.js');
      const result = await updateProviderProfile('user_123', 'token', {
        businessName: 'Updated Business',
      });

      expect(result.business_name).toBe('Updated Business');
    });
  });

  describe('submitVerificationDocuments', () => {
    it('should submit verification documents and set status to pending_verification', async () => {
      vi.mocked(mockSupabase.from).mockImplementation((tableName: string) => {
        if (tableName === 'provider_profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { verification_status: 'unverified' },
                  error: null,
                })),
              })),
            })),
            update: vi.fn(() => ({
              eq: vi.fn(() => Promise.resolve({ error: null })),
            })),
          } as any;
        }
        if (tableName === 'provider_verification_documents') {
          return {
            insert: vi.fn(() => ({
              select: vi.fn(() => Promise.resolve({ data: [{ id: 'doc_1' }], error: null })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { submitVerificationDocuments } = await import('./service.js');
      const result = await submitVerificationDocuments('user_123', 'token', [
        {
          documentType: 'national_id',
          fileUrl: 'https://example.com/id.pdf',
          fileName: 'id.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1024,
        },
      ]);

      expect(result).toHaveLength(1);
    });

    it('should throw ConflictError when already verified', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: { verification_status: 'verified' },
              error: null,
            })),
          })),
        })),
      } as any);

      const { submitVerificationDocuments } = await import('./service.js');
      await expect(submitVerificationDocuments('user_123', 'token', [])).rejects.toThrow(
        'already verified'
      );
    });

    it('should throw NotFoundError when provider does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: null })),
          })),
        })),
      } as any);

      const { submitVerificationDocuments } = await import('./service.js');
      await expect(submitVerificationDocuments('nonexistent', 'token', [])).rejects.toThrow(
        'Provider profile'
      );
    });
  });

  describe('getVerificationDocuments', () => {
    it('should return list of verification documents', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => Promise.resolve({ data: [{ id: 'doc_1' }], error: null })),
          })),
        })),
      } as any);

      const { getVerificationDocuments } = await import('./service.js');
      const result = await getVerificationDocuments('user_123', 'token');

      expect(result).toHaveLength(1);
    });
  });

  describe('createPaymentAccountOnboarding', () => {
    it('should create payment account and return onboarding URL', async () => {
      vi.mocked(mockSupabase.from).mockImplementation((tableName: string) => {
        if (tableName === 'provider_payment_accounts') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({ data: null, error: null })),
              })),
            })),
            insert: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { id: 'pay_123', paydunya_account_id: null },
                  error: null,
                })),
              })),
            })),
          } as any;
        }
        if (tableName === 'users') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { id: 'user_123', email: 'test@example.com' },
                  error: null,
                })),
              })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { createPaymentAccountOnboarding } = await import('./service.js');
      const result = await createPaymentAccountOnboarding('user_123', 'token');

      expect(result.onboardingUrl).toBeDefined();
      expect(result.expiresAt).toBeDefined();
    });

    it('should return existing payment account if already created', async () => {
      vi.mocked(mockSupabase.from).mockImplementation((tableName: string) => {
        if (tableName === 'provider_payment_accounts') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { id: 'pay_123', paydunya_account_id: 'paydunya_acc_123', onboarding_complete: true },
                  error: null,
                })),
              })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { createPaymentAccountOnboarding } = await import('./service.js');
      const result = await createPaymentAccountOnboarding('user_123', 'token');

      expect(result.onboardingUrl).toBeDefined();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      vi.mocked(mockSupabase.from).mockImplementation((tableName: string) => {
        if (tableName === 'provider_payment_accounts') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({ data: null, error: null })),
              })),
            })),
          } as any;
        }
        if (tableName === 'users') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({ data: null, error: null })),
              })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { createPaymentAccountOnboarding } = await import('./service.js');
      await expect(createPaymentAccountOnboarding('nonexistent', 'token')).rejects.toThrow(
        'User'
      );
    });
  });

  describe('getPaymentAccountStatus', () => {
    it('should return payment account status', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: { id: 'pay_123', account_type: 'paydunya', onboarding_complete: true },
              error: null,
            })),
          })),
        })),
      } as any);

      const { getPaymentAccountStatus } = await import('./service.js');
      const result = await getPaymentAccountStatus('user_123', 'token');

      expect(result).not.toBeNull();
      expect(result?.account_type).toBe('paydunya');
    });

    it('should return null when no payment account exists', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: null })),
          })),
        })),
      } as any);

      const { getPaymentAccountStatus } = await import('./service.js');
      const result = await getPaymentAccountStatus('user_123', 'token');

      expect(result).toBeNull();
    });
  });

  describe('syncPaymentAccount', () => {
    it('should sync payment account from webhook', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: { id: 'pay_123', account_type: 'paydunya' },
              error: null,
            })),
          })),
        })),
      } as any);

      const { syncPaymentAccount } = await import('./service.js');
      const result = await syncPaymentAccount('user_123');

      expect(result?.id).toBe('pay_123');
    });

    it('should return null when no payment account exists', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: null })),
          })),
        })),
      } as any);

      const { syncPaymentAccount } = await import('./service.js');
      const result = await syncPaymentAccount('nonexistent');

      expect(result).toBeNull();
    });
  });
});
