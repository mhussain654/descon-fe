import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { createQueryClientTestLifecycle } from '../testSupport/queryClientTestLifecycle';
import { AuthProvider, useAuth } from './AuthContext';

jest.mock('expo-secure-store', () => {
  let store = {};
  return {
    getItemAsync: jest.fn((key) => Promise.resolve(store[key] ?? null)),
    setItemAsync: jest.fn((key, value) => {
      store[key] = value;
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((key) => {
      delete store[key];
      return Promise.resolve();
    }),
    __reset: () => {
      store = {};
    },
    __setRaw: (key, value) => {
      store[key] = value;
    },
  };
});

const { createTestQueryClient, trackRender, cleanup } = createQueryClientTestLifecycle();

const REFRESHED = {
  accessToken: 'token-2',
  refreshToken: 'refresh-2',
  candidateId: 'candidate_refreshed',
  candidateName: 'Ahmed Ali',
  preferredLocale: 'en',
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  consent: { currentPolicyVersion: 'v1', accepted: true, acceptedAt: '2026-09-06T12:00:00Z' },
};

function stubClient(refreshSession) {
  return { requestOtp: jest.fn(), resendOtp: jest.fn(), verifyOtp: jest.fn(), refreshSession };
}

function storedSession(overrides = {}) {
  return JSON.stringify({ ...REFRESHED, accessToken: 'old', refreshToken: 'old-refresh', candidateId: 'candidate_old', ...overrides });
}

function renderWithProviders(ui, client) {
  const queryClient = createTestQueryClient();
  return {
    ...trackRender(
      render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider client={client}>{ui}</AuthProvider>
        </QueryClientProvider>
      )
    ),
    queryClient,
  };
}

function Probe() {
  const { status, session, login, logout, sessionExpired } = useAuth();
  return (
    <>
      <Text testID="status">{status}</Text>
      <Text testID="expired">{String(sessionExpired)}</Text>
      <Text testID="candidate">{session?.candidateId ?? 'none'}</Text>
      <Pressable
        testID="login"
        onPress={() =>
          login({
            accessToken: 'token',
            refreshToken: 'refresh',
            candidateId: 'candidate_1',
            candidateName: 'Ahmed Ali',
            preferredLocale: 'en',
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            consent: { currentPolicyVersion: 'v1', accepted: true, acceptedAt: '2026-09-06T12:00:00Z' },
          }).catch(() => {})
        }
      >
        <Text>login</Text>
      </Pressable>
      <Pressable
        testID="login-short"
        onPress={() =>
          login({
            accessToken: 'token',
            refreshToken: 'refresh',
            candidateId: 'candidate_short',
            candidateName: 'Ahmed Ali',
            preferredLocale: 'en',
            expiresAt: new Date(Date.now() + 1000).toISOString(),
            consent: { currentPolicyVersion: 'v1', accepted: true, acceptedAt: '2026-09-06T12:00:00Z' },
          }).catch(() => {})
        }
      >
        <Text>login-short</Text>
      </Pressable>
      <Pressable testID="logout" onPress={() => logout()}>
        <Text>logout</Text>
      </Pressable>
    </>
  );
}

function TokenProbe() {
  const { getAccessToken } = useAuth();
  const [result, setResult] = React.useState('idle');
  const fetchTwice = () =>
    Promise.all([getAccessToken(), getAccessToken()])
      .then((tokens) => setResult(tokens.join(',')))
      .catch((error) => setResult(`error:${error.code}`));
  return (
    <>
      <Probe />
      <Text testID="token-result">{result}</Text>
      <Pressable testID="fetch" onPress={fetchTwice}>
        <Text>fetch</Text>
      </Pressable>
    </>
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    jest.requireMock('expo-secure-store').__reset();
  });

  afterEach(async () => {
    await cleanup();
  });

  it('starts as "restoring" and resolves to unauthenticated once the secure-store read finishes', async () => {
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
  });

  it('becomes authenticated once login() resolves (persistence succeeded)', async () => {
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');

    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_1');
    expect(jest.requireMock('expo-secure-store').setItemAsync).toHaveBeenCalledWith(
      'descon.candidateSession',
      expect.any(String)
    );
  });

  it('persists the session to secure storage and restores it on the next mount', async () => {
    const first = renderWithProviders(<Probe />);
    await first.findByText('unauthenticated');
    fireEvent.press(first.getByTestId('login'));
    await waitFor(() => expect(first.getByTestId('status')).toHaveTextContent('authenticated'));
    first.unmount();

    const second = renderWithProviders(<Probe />);
    const status = await second.findByTestId('status');
    await waitFor(() => expect(status).toHaveTextContent('authenticated'));
    expect(second.getByTestId('candidate')).toHaveTextContent('candidate_1');
  });

  it('clears the session and secure storage on manual logout', async () => {
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    fireEvent.press(screen.getByTestId('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('expired')).toHaveTextContent('false');
    await waitFor(() =>
      expect(jest.requireMock('expo-secure-store').deleteItemAsync).toHaveBeenCalledWith('descon.candidateSession')
    );
  });

  it('ends the session on the server with its refresh token when the candidate signs out', async () => {
    const endSession = jest.fn().mockResolvedValue(undefined);
    renderWithProviders(<Probe />, { ...stubClient(jest.fn()), endSession });
    await screen.findByText('unauthenticated');
    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    fireEvent.press(screen.getByTestId('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(endSession).toHaveBeenCalledWith('refresh');
  });

  it('still signs out locally when ending the session on the server fails', async () => {
    const endSession = jest.fn(() => new Promise(() => {}));
    renderWithProviders(<Probe />, { ...stubClient(jest.fn()), endSession });
    await screen.findByText('unauthenticated');
    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    fireEvent.press(screen.getByTestId('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it('clears the TanStack Query cache on logout', async () => {
    const queryClient = createTestQueryClient();
    const clearSpy = jest.spyOn(queryClient, 'clear');
    trackRender(
      render(
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <Probe />
          </AuthProvider>
        </QueryClientProvider>
      )
    );
    await screen.findByText('unauthenticated');
    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    fireEvent.press(screen.getByTestId('logout'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));

    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });

  async function loginShort(client) {
    jest.useFakeTimers();
    renderWithProviders(<Probe />, client);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.press(screen.getByTestId('login-short'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
  }

  it('ends the session as expired when the server rejects the refresh token while the app is open', async () => {
    const refreshSession = jest.fn().mockRejectedValue({ code: 'SESSION_EXPIRED' });
    const endSession = jest.fn();
    await loginShort({ ...stubClient(refreshSession), endSession });

    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });

    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('expired')).toHaveTextContent('true');
    // The server already ended it: nothing to sign out of there.
    expect(endSession).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('renews the session shortly before expiry and persists the rotated tokens', async () => {
    const refreshSession = jest.fn().mockResolvedValue(REFRESHED);
    await loginShort(stubClient(refreshSession));

    await act(async () => {
      await jest.advanceTimersByTimeAsync(6000);
    });

    expect(refreshSession).toHaveBeenCalledWith('refresh');
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_refreshed');
    const persisted = JSON.parse(await jest.requireMock('expo-secure-store').getItemAsync('descon.candidateSession'));
    expect(persisted.refreshToken).toBe('refresh-2');
    jest.useRealTimers();
  });

  it('stays signed in and retries when the refresh fails transiently', async () => {
    const refreshSession = jest.fn().mockRejectedValueOnce({ code: 'NETWORK_ERROR' }).mockResolvedValue(REFRESHED);
    await loginShort(stubClient(refreshSession));

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_short');

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_refreshed');
    jest.useRealTimers();
  });

  it('does not restore a session on mount when the SecureStore read rejects', async () => {
    jest.requireMock('expo-secure-store').getItemAsync.mockImplementationOnce(() =>
      Promise.reject(new Error('keystore unavailable'))
    );
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
  });

  it('deletes and ignores a malformed persisted session instead of restoring it', async () => {
    jest.requireMock('expo-secure-store').__setRaw('descon.candidateSession', 'not valid json');
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
    await waitFor(() =>
      expect(jest.requireMock('expo-secure-store').deleteItemAsync).toHaveBeenCalledWith('descon.candidateSession')
    );
  });

  it('deletes and ignores a persisted session missing required fields instead of restoring it', async () => {
    jest.requireMock('expo-secure-store').__setRaw('descon.candidateSession', JSON.stringify({ accessToken: 'x' }));
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
    await waitFor(() =>
      expect(jest.requireMock('expo-secure-store').deleteItemAsync).toHaveBeenCalledWith('descon.candidateSession')
    );
  });

  it('deletes and ignores a persisted session that has already expired instead of restoring it', async () => {
    jest.requireMock('expo-secure-store').__setRaw(
      'descon.candidateSession',
      JSON.stringify({
        accessToken: 'x',
        refreshToken: 'y',
        candidateId: 'y',
        candidateName: 'Ahmed Ali',
        preferredLocale: 'en',
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      })
    );
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
    await waitFor(() =>
      expect(jest.requireMock('expo-secure-store').deleteItemAsync).toHaveBeenCalledWith('descon.candidateSession')
    );
  });

  it('logs the candidate out even when SecureStore deletion fails, and overwrites the entry with an expired marker so it cannot be restored later', async () => {
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');
    fireEvent.press(screen.getByTestId('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    const secureStoreMock = jest.requireMock('expo-secure-store');
    secureStoreMock.deleteItemAsync.mockImplementationOnce(() => Promise.reject(new Error('keystore locked')));

    fireEvent.press(screen.getByTestId('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');

    await waitFor(() => expect(secureStoreMock.setItemAsync).toHaveBeenCalledWith('descon.candidateSession', expect.stringContaining('"accessToken":""')));
  });

  it('rejects login() when SecureStore persistence fails, without changing status', async () => {
    renderWithProviders(<Probe />);
    await screen.findByText('unauthenticated');

    const secureStoreMock = jest.requireMock('expo-secure-store');
    secureStoreMock.setItemAsync.mockImplementationOnce(() => Promise.reject(new Error('keystore full')));

    fireEvent.press(screen.getByTestId('login'));

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
    expect(screen.getByTestId('candidate')).toHaveTextContent('none');
  });

  describe('session renewal', () => {
    it('renews an expired stored session from its refresh token on launch and persists the rotated one', async () => {
      const store = jest.requireMock('expo-secure-store');
      store.__setRaw('descon.candidateSession', storedSession({ expiresAt: new Date(Date.now() - 60_000).toISOString() }));
      const refreshSession = jest.fn().mockResolvedValue(REFRESHED);

      renderWithProviders(<Probe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      expect(refreshSession).toHaveBeenCalledWith('old-refresh');
      expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_refreshed');
      expect(JSON.parse(await store.getItemAsync('descon.candidateSession')).refreshToken).toBe('refresh-2');
    });

    it('discards the stored session when the server rejects its refresh token', async () => {
      const store = jest.requireMock('expo-secure-store');
      store.__setRaw('descon.candidateSession', storedSession({ expiresAt: new Date(Date.now() - 60_000).toISOString() }));
      const refreshSession = jest.fn().mockRejectedValue({ code: 'SESSION_EXPIRED' });

      renderWithProviders(<Probe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
      expect(await store.getItemAsync('descon.candidateSession')).toBeNull();
    });

    it('stays signed in on the stored session when the launch refresh fails transiently, so no new OTP is needed', async () => {
      const store = jest.requireMock('expo-secure-store');
      store.__setRaw('descon.candidateSession', storedSession({ expiresAt: new Date(Date.now() - 60_000).toISOString() }));
      const refreshSession = jest.fn().mockRejectedValue({ code: 'OFFLINE' });

      renderWithProviders(<Probe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      expect(refreshSession).toHaveBeenCalledWith('old-refresh');
      expect(await store.getItemAsync('descon.candidateSession')).not.toBeNull();
    });

    it('does not refresh a stored session whose access token is still valid', async () => {
      const store = jest.requireMock('expo-secure-store');
      store.__setRaw('descon.candidateSession', storedSession());
      const refreshSession = jest.fn();

      renderWithProviders(<Probe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      expect(refreshSession).not.toHaveBeenCalled();
    });
  });

  describe('getAccessToken', () => {
    const expiredStored = () =>
      jest.requireMock('expo-secure-store').__setRaw(
        'descon.candidateSession',
        storedSession({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
      );

    it('opens the app on an expired stored session without waiting for the network', async () => {
      expiredStored();
      const refreshSession = jest.fn(() => new Promise(() => {}));

      renderWithProviders(<Probe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      expect(screen.getByTestId('candidate')).toHaveTextContent('candidate_old');
    });

    it('renews an expired token before handing it out, sharing one refresh between parallel requests', async () => {
      expiredStored();
      const refreshSession = jest.fn().mockResolvedValue(REFRESHED);

      renderWithProviders(<TokenProbe />, stubClient(refreshSession));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      fireEvent.press(screen.getByTestId('fetch'));

      await waitFor(() => expect(screen.getByTestId('token-result')).toHaveTextContent('token-2,token-2'));
      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(refreshSession).toHaveBeenCalledWith('old-refresh');
    });

    it('returns a still-valid token without refreshing', async () => {
      jest.requireMock('expo-secure-store').__setRaw('descon.candidateSession', storedSession());
      const refreshSession = jest.fn();

      renderWithProviders(<TokenProbe />, stubClient(refreshSession));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      fireEvent.press(screen.getByTestId('fetch'));

      await waitFor(() => expect(screen.getByTestId('token-result')).toHaveTextContent('old,old'));
      expect(refreshSession).not.toHaveBeenCalled();
    });

    it('signs out as expired only when the server rejects the refresh token', async () => {
      expiredStored();
      const refreshSession = jest.fn().mockRejectedValue({ code: 'SESSION_EXPIRED' });

      renderWithProviders(<TokenProbe />, stubClient(refreshSession));

      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
      expect(screen.getByTestId('expired')).toHaveTextContent('true');
      expect(await jest.requireMock('expo-secure-store').getItemAsync('descon.candidateSession')).toBeNull();
    });

    it('rejects with OFFLINE and keeps the candidate signed in when the renewal cannot reach the server', async () => {
      expiredStored();
      const refreshSession = jest.fn().mockRejectedValue({ code: 'OFFLINE' });

      renderWithProviders(<TokenProbe />, stubClient(refreshSession));
      await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
      fireEvent.press(screen.getByTestId('fetch'));

      await waitFor(() => expect(screen.getByTestId('token-result')).toHaveTextContent('error:OFFLINE'));
      expect(screen.getByTestId('status')).toHaveTextContent('authenticated');
    });
  });
});
