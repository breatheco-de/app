import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { Box, Text, Flex, Button } from '@chakra-ui/react';
import useTranslation from 'next-translate/useTranslation';
import useAuth from '../hooks/useAuth';
import useStyle from '../hooks/useStyle';
import bc from '../services/breathecode';
import CardForm from '../components/Checkout/CardForm';
import asPrivate from '../context/PrivateRouteWrapper';
import Icon from '../components/Icon';
import useCustomToast from '../hooks/useCustomToast';
import signupAction from '../store/actions/signupAction';
import { WHITE_LABEL_ACADEMY } from '../utils/variables';

const parseAcademyId = (value) => {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const academyIdFromBilling = (items = []) => {
  const preferred = items.find((item) => (
    ['PAYMENT_ISSUE', 'ERROR'].includes(item?.status) && item?.academy?.id
  ));
  return preferred?.academy?.id || items.find((item) => item?.academy?.id)?.academy?.id || null;
};

function ChangeCardPage() {
  const router = useRouter();
  const { createToast } = useCustomToast({ toastId: 'err-message-card-toast' });
  const { backgroundColor, fontColor } = useStyle();
  const { setIsSubmittingPayment } = signupAction();

  const { t } = useTranslation('payment');
  const { user, cohorts } = useAuth();

  const [isSuccess, setIsSuccess] = useState(false);
  const [academyId, setAcademyId] = useState(null);
  const [isResolvingAcademy, setIsResolvingAcademy] = useState(true);

  const handleCardSubmit = async (token, actions) => {
    try {
      if (!token?.id) {
        throw new Error(t('missing-token'));
      }
      if (!academyId) {
        throw new Error(t('missing-academy'));
      }

      const response = await bc.payment().addCard({
        token: token.id,
        academy: academyId,
      });
      const { data } = response;
      if (data.status === 'ok') {
        setIsSuccess(true);
      } else {
        const errorMessage = data?.detail || 'Payment failed';
        throw new Error(errorMessage);
      }
    } catch (err) {
      console.error('Error updating card:', err);

      createToast({
        position: 'top',
        title: t('card decline'),
        description: err.message,
        status: 'error',
        duration: 7000,
        isClosable: true,
      });
    } finally {
      setIsSubmittingPayment(false);
      actions?.setSubmitting?.(false);
    }
  };

  useEffect(() => {
    if (user) return;

    createToast({
      position: 'top',
      title: 'You need to be logged in to access this page',
      status: 'error',
      duration: 7000,
      isClosable: true,
    });
    router.push('/login');
  }, [user]);

  useEffect(() => {
    if (!user || !router.isReady) return undefined;

    let cancelled = false;

    const resolveAcademyId = async () => {
      setIsResolvingAcademy(true);

      const queryAcademy = parseAcademyId(router.query.academy);
      if (queryAcademy) {
        if (!cancelled) {
          setAcademyId(queryAcademy);
          setIsResolvingAcademy(false);
        }
        return;
      }

      const whiteLabelAcademy = parseAcademyId(String(WHITE_LABEL_ACADEMY || '').split(',')[0]);
      if (whiteLabelAcademy) {
        if (!cancelled) {
          setAcademyId(whiteLabelAcademy);
          setIsResolvingAcademy(false);
        }
        return;
      }

      try {
        const { data } = await bc.payment({
          status: 'ACTIVE,FREE_TRIAL,PAYMENT_ISSUE,ERROR,FULLY_PAID',
        }).subscriptions();

        const billingAcademy = academyIdFromBilling(data?.subscriptions)
          || academyIdFromBilling(data?.plan_financings);
        if (billingAcademy) {
          if (!cancelled) {
            setAcademyId(billingAcademy);
            setIsResolvingAcademy(false);
          }
          return;
        }
      } catch (err) {
        console.error('Error resolving academy for card update:', err);
      }

      const cohortAcademy = cohorts?.find((cohort) => cohort?.academy?.id)?.academy?.id || null;
      if (!cancelled) {
        setAcademyId(cohortAcademy);
        setIsResolvingAcademy(false);
      }
    };

    resolveAcademyId();

    return () => {
      cancelled = true;
    };
  }, [user, cohorts, router.isReady, router.query.academy]);

  return (
    <Box
      display="flex"
      justifyContent="center"
      alignItems="center"
      background={backgroundColor}
      minHeight="70vh"
    >
      <Box
        maxWidth="600px"
        width="100%"
        p={6}
        borderRadius="md"
        textAlign="center"
      >
        <Text fontSize="xl" fontWeight="bold" mb={4} color={fontColor}>{t('change-card-info')}</Text>
        {!isSuccess ? (
          <>
            {isResolvingAcademy && (
              <Text color={fontColor}>{t('loading-academy')}</Text>
            )}
            {!isResolvingAcademy && !academyId && (
              <Text color={fontColor}>{t('missing-academy')}</Text>
            )}
            {!isResolvingAcademy && academyId && (
              <CardForm academyId={academyId} onSubmit={handleCardSubmit} buttonText={t('change-card-info-action')} />
            )}
          </>
        ) : (
          <>
            <Box
              display="flex"
              width={{ base: 'auto', lg: '490px' }}
              height="auto"
              flexDirection="column"
              minWidth={{ base: 'auto', md: '100%' }}
              background="green.light"
              p={{ base: '20px 0', md: '30px 0' }}
              borderRadius="15px"
            >
              <Flex flexDirection="column" gridGap="24px" borderRadius="3px" alignItems="center" padding="16px 8px">
                <Icon icon="feedback-like" width="60px" height="60px" />
                <Text size="14px" fontWeight={700} textAlign="center" color="black">
                  {t('payment-success')}
                </Text>
              </Flex>
            </Box>
            <Button
              width="100%"
              variant="default"
              height="40px"
              mt="10px"
              onClick={() => router.push('/profile/subscriptions')}
            >
              {t('go-to-user-subs')}
            </Button>
          </>
        )}
      </Box>
    </Box>
  );
}

export default asPrivate(ChangeCardPage);
