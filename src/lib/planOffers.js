import bc from '../services/breathecode';
import axiosInstance from '../axios';
import { getQueryString, getToken } from '../utils';

const planOfferCache = new Map();

const wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

export const waitForPlanOfferSession = async () => {
  if (typeof window === 'undefined') return;

  const token = getQueryString('token') || getToken();
  if (!token) return;

  const waitUntilAuthorized = async (startedAt) => {
    if (axiosInstance.defaults.headers.common.Authorization || Date.now() - startedAt >= 10000) {
      return;
    }
    await wait(40);
    await waitUntilAuthorized(startedAt);
  };

  await waitUntilAuthorized(Date.now());
};

export const getPlanOffers = async ({ originalPlan, countryCode } = {}) => {
  await waitForPlanOfferSession();

  const authKey = axiosInstance.defaults.headers.common.Authorization || 'anon';
  const cacheKey = `${originalPlan || ''}::${countryCode || ''}::${authKey}`;

  if (planOfferCache.has(cacheKey)) {
    return planOfferCache.get(cacheKey);
  }

  const { data } = await bc.payment({
    original_plan: originalPlan,
    country_code: countryCode,
  }).planOffer();

  const offers = Array.isArray(data) ? data : [];
  planOfferCache.set(cacheKey, offers);
  return offers;
};

export const suggestedPlanIncludesCohort = (suggestedPlan, cohortSlug) => {
  if (!cohortSlug) return false;
  const cohorts = suggestedPlan?.cohort_set?.cohorts || [];
  return cohorts.some((cohort) => cohort?.slug === cohortSlug || cohort === cohortSlug);
};

export const filterOffersByCourseCohort = (offers, cohortSlug) => (
  (offers || []).filter((offer) => suggestedPlanIncludesCohort(offer?.suggested_plan, cohortSlug))
);

export const isPayablePlanOption = (option) => (
  Number(option?.price) > 0
  && !option?.isFreeTier
  && option?.type !== 'FREE'
  && option?.type !== 'TRIAL'
);

export const getLowestPayableOption = (planDataList = []) => {
  const seen = new Set();
  const options = planDataList.flatMap((planData) => {
    const combined = [
      ...(planData?.paymentOptions || []),
      ...(planData?.financingOptions || []),
      ...(planData?.plans || []),
    ];
    return combined.filter((option) => {
      if (!isPayablePlanOption(option)) return false;
      const key = `${option?.plan_slug || ''}::${option?.plan_id || ''}::${option?.period || ''}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

  return options.reduce((lowest, option) => {
    if (!lowest) return option;
    return Number(option.price) < Number(lowest.price) ? option : lowest;
  }, null);
};

export const getPlanOfferDestination = ({ originalPlanSlug, suggestedSlugs = [] }) => {
  const uniqueSuggested = [...new Set((suggestedSlugs || []).filter(Boolean))];
  if (uniqueSuggested.length === 1) {
    return `/checkout?plan=${uniqueSuggested[0]}`;
  }
  if (uniqueSuggested.length > 1 && originalPlanSlug) {
    return `/pricing?plan=${originalPlanSlug}`;
  }
  return null;
};
