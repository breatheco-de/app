import { useRouter } from 'next/router';
import signupAction from '../store/actions/signupAction';
import subscriptionAction from '../store/actions/subscriptionAction';
import bc from '../services/breathecode';
import useCustomToast from './useCustomToast';
import { toCapitalize, unSlugify } from '../utils';
import { getPlanOffers } from '../lib/planOffers';
import useSession from './useSession';

let subscriptionsViewOpen = false;

export const setSubscriptionsViewOpen = (open) => {
  subscriptionsViewOpen = open;
};

const useSubscriptions = () => {
  const { state, setAreSubscriptionsFetched, setSubscriptionsLoading, setSubscriptions, setCancelSubscription, setReactivateSubscription } = subscriptionAction();
  const { subscriptions } = state;
  const {
    setPaymentStatus,
  } = signupAction();
  const { createToast } = useCustomToast({ toastId: 'canceling-subscription-error-action' });
  const router = useRouter();
  const { location } = useSession();
  const countryCode = location?.countryShort;

  const SUBS_STATUS = {
    ACTIVE: 'ACTIVE',
    FREE_TRIAL: 'FREE_TRIAL',
    FULLY_PAID: 'FULLY_PAID',
    CANCELLED: 'CANCELLED',
    PAYMENT_ISSUE: 'PAYMENT_ISSUE',
  };

  const getPlanOffer = async (slug) => {
    const offers = await getPlanOffers({
      originalPlan: slug,
      countryCode,
    });

    return offers;
  };

  const managePlanOffer = async ({ slug }) => {
    try {
      const offers = await getPlanOffer(slug);
      const suggestedPlans = (offers || [])
        .map((offer) => offer?.suggested_plan)
        .filter((plan) => plan?.slug);

      if (suggestedPlans.length > 0) {
        const firstSuggested = suggestedPlans[0];
        const outOfConsumables = offers[0]?.original_plan?.service_items?.some((item) => item.how_many === 0);

        return {
          title: toCapitalize(unSlugify(String(firstSuggested.slug))),
          slug: firstSuggested.slug,
          slugs: suggestedPlans.map((plan) => plan.slug),
          suggestedPlans,
          originalPlanSlug: slug,
          outOfConsumables,
        };
      }
      return null;
    } catch (e) {
      return null;
    }
  };

  const getSubscriptions = async ({ includeBilling = false } = {}) => {
    const query = {
      status: 'ACTIVE,FREE_TRIAL,FULLY_PAID,CANCELLED,PAYMENT_ISSUE,EXPIRED,ERROR',
    };
    if (includeBilling) query.include_billing = 'true';

    const { data } = await bc.payment(query).subscriptions();
    return data;
  };

  const initializeSubscriptionsData = async ({ includeBilling = false } = {}) => {
    let result;
    try {
      setSubscriptionsLoading(true);

      const data = await getSubscriptions({ includeBilling });
      const planOfferCache = {};

      const manageCachedPlanOffer = async ({ slug }) => {
        if (!slug) return null;
        if (!Object.prototype.hasOwnProperty.call(planOfferCache, slug)) {
          planOfferCache[slug] = managePlanOffer({ slug });
        }

        return planOfferCache[slug];
      };

      const subscriptionsDataWithPlanOffer = await Promise.all(data.subscriptions.map(async (s) => {
        const planOffer = await manageCachedPlanOffer({ slug: s?.plans[0]?.slug });
        return { ...s, type: 'subscription', planOffer };
      }));

      const planFinancingsDataWithPlanOffer = await Promise.all(data.plan_financings.map(async (f) => {
        const planOffer = await manageCachedPlanOffer({ slug: f?.plans[0]?.slug });
        return { ...f, type: 'plan_financing', planOffer };
      }));

      result = {
        subscriptions: subscriptionsDataWithPlanOffer,
        plan_financings: planFinancingsDataWithPlanOffer,
      };

      if (includeBilling || !subscriptionsViewOpen) {
        setSubscriptions(result);
      }
    } catch (error) {
      result = error;
    } finally {
      setSubscriptionsLoading(false);
      setAreSubscriptionsFetched(true);
      // eslint-disable-next-line no-unsafe-finally
      return result;
    }
  };

  const cancelSubscription = async (id) => {
    try {
      const { data } = await bc.payment().cancelMySubscription(id);
      setCancelSubscription(data);
      return data;
    } catch (err) {
      createToast({
        position: 'top',
        title: 'Error while cancelling subscription',
        status: 'error',
        duration: 5000,
        isClosable: true,
      });
      return err;
    }
  };

  const reactivateSubscription = async (subscription) => {
    const planStatus = subscription?.status;
    const planSlug = subscription?.plans[0]?.slug;
    if (planStatus === 'CANCELLED') {
      const now = new Date();
      const isStillValid = subscription && (
        (subscription.valid_until && new Date(subscription.valid_until) > now)
        || (subscription.next_payment_at && new Date(subscription.next_payment_at) > now)
      );

      if (isStillValid) {
        try {
          const { data } = await bc.payment({ }).reactivateMySubscription(subscription.id);
          setReactivateSubscription(data);
          return data;
        } catch (error) {
          console.error('Error reactivating subscription:', error);
          throw error;
        }
      } else {
        setPaymentStatus('idle');
        router.push(`/checkout?plan=${planSlug}`);
      }
    }
    throw new Error('Subscription is not cancelled');
  };

  const allSubscriptions = (subscriptions?.subscriptions
    && subscriptions?.plan_financings
    && [...subscriptions.subscriptions, ...subscriptions.plan_financings]) || [];

  return {
    ...state,
    state,
    allSubscriptions,
    SUBS_STATUS,
    getPlanOffer,
    initializeSubscriptionsData,
    cancelSubscription,
    reactivateSubscription,
    getSubscriptions,
  };
};

export default useSubscriptions;
