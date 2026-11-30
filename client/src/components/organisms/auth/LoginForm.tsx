import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/atoms/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/atoms/card';
import { Spinner } from '@/components/atoms/spinner';
import { toast } from '@/components/atoms/sonner';
import { useAuth } from '@/hooks/useAuth';

/** Organism: owns the sign-in interaction and talks to the auth session. */
export function LoginForm() {
  const { t } = useTranslation();
  const { signIn, isConfigured } = useAuth();
  const [isSigningIn, setIsSigningIn] = useState(false);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signIn();
    } catch (error) {
      toast.error(t('auth.failed'), { description: (error as Error)?.message });
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle>{t('auth.signIn')}</CardTitle>
        <CardDescription>{t('auth.signInPrompt')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button className="w-full" onClick={handleSignIn} disabled={!isConfigured || isSigningIn}>
          {isSigningIn ? <Spinner /> : null}
          {t('auth.signInWithGoogle')}
        </Button>

        {!isConfigured ? (
          <p className="text-sm text-norn-error-text">{t('auth.notConfigured')}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
