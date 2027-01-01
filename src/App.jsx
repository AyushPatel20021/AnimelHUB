import { useLocation, useNavigate } from 'react-router-dom';
import './App.css';
import { AuthFlow, useAuthSession } from './components/auth';
import { BootScreen, OfflinePopup } from './components/common';
import { AnimalHubApp } from './components/marketplace';
import { useAndroidBackButton } from './lib/native';

export default function App() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  useAndroidBackButton(routerNavigate, location.pathname);
  const {
    currentUser,
    setCurrentUser,
    authReady,
    sessionError,
    clearSessionError,
    googleClientId,
    authConfigError,
    refreshAuthConfig,
    restoreSession,
    logout,
    openAuthView,
  } = useAuthSession();

  let content;
  if (!authReady) {
    content = (
      <BootScreen
        role="status"
        ariaLive="polite"
        message="Loading your account…"
      />
    );
  } else if (!currentUser && sessionError) {
    content = (
      <BootScreen
        role="alert"
        message={sessionError}
        actions={
          <>
            <button
              type="button"
              className="submit-button"
              onClick={restoreSession}
            >
              Retry connection
            </button>
            <button
              type="button"
              className="google-button"
              onClick={() => {
                clearSessionError();
                routerNavigate('/login', { replace: true });
              }}
            >
              Continue to Login / Sign up
            </button>
          </>
        }
      />
    );
  } else if (!currentUser) {
    content = (
      <AuthFlow
        googleClientId={googleClientId}
        authConfigError={authConfigError}
        onRefreshAuthConfig={refreshAuthConfig}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          clearSessionError();
        }}
      />
    );
  } else {
    content = (
      <AnimalHubApp
        currentUser={currentUser}
        authReady={authReady}
        onUserChange={setCurrentUser}
        onOpenAuth={openAuthView}
        onLogout={logout}
      />
    );
  }

  return (
    <>
      {content}
      <OfflinePopup />
    </>
  );
}
