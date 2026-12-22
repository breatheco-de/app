/* eslint-disable camelcase */
import { slugToTitle, unSlugifyCapitalize } from '../utils';
import normalizeCheckoutBullets from '../utils/normalizeCheckoutBullets';
import { BASE_PLAN, currenciesSymbols } from '../utils/variables';
import bc from '../services/breathecode';
import { getPlanOffers } from '../lib/planOffers';

const getLegacyCheckoutFeaturedInfo = async (planSlug, fallbackFeaturedInfo, locale = 'en') => {
  if (typeof window === 'undefined') return fallbackFeaturedInfo;

  try {
    const response = await fetch(`/locales/${locale}/plans/${planSlug}.json`);
    if (!response.ok) return fallbackFeaturedInfo;

    const planTranslation = await response.json();
    const checkoutFeatures = planTranslation?.info?.checkout_features;

    return Array.isArray(checkoutFeatures) ? checkoutFeatures : fallbackFeaturedInfo;
  } catch (error) {
    return fallbackFeaturedInfo;
  }
};

const resolveCheckoutFeaturedInfo = async (planData, countryCode, locale = 'en') => {
  if (Array.isArray(planData?.features) && planData.features.length > 0) {
    return normalizeCheckoutBullets(planData.features);
  }

  const slug = encodeURIComponent(planData?.slug);
  const resp = await bc.payment({ country_code: countryCode }).getServiceItemsByPlan(slug);
  if (!resp) {
    throw new Error('The plan does not exist');
  }

  const legacyInfo = await getLegacyCheckoutFeaturedInfo(planData?.slug, resp?.data, locale);
  return normalizeCheckoutBullets(legacyInfo);
};

export const SUBS_STATUS = {
  ACTIVE: 'ACTIVE',
  FREE_TRIAL: 'FREE_TRIAL',
  FULLY_PAID: 'FULLY_PAID',
  CANCELLED: 'CANCELLED',
  PAYMENT_ISSUE: 'PAYMENT_ISSUE',
};

/**
 * Process the plans data and return the formatted data.
 *
 * @param {object} data - The plans data
 * @param {object} options - Options for processing the plans (optional)
 * @param {boolean} options.monthly - Whether to include monthly plans (default: true)
 * @param {boolean} options.quarterly - Whether to include quarterly plans (default: true)
 * @param {boolean} options.halfYearly - Whether to include half-yearly plans (default: true)
 * @param {boolean} options.yearly - Whether to include yearly plans (default: true)
 * @param {string} options.planType - Tag to be added to the plan data (optional)
 * @param {object} translations - Translations for plan content (optional)
 * @returns {Promise<object>} - The processed plans data
 */
export const processPlans = (data, {
  monthly = true,
  quarterly = true,
  halfYearly = true,
  yearly = true,
  planType = '',
  country_code = undefined,
  locale = 'en',
} = {}, translations = {}) => new Promise((resolve, reject) => {
  const process = async () => {
    try {
      // Helper function to format price text without unnecessary decimals
      const formatPriceText = (price, currencyCode) => {
        const symbol = currenciesSymbols[currencyCode] || '$';
        const numPrice = Number(price);
        return `${symbol}${numPrice % 1 === 0 ? numPrice.toFixed(0) : numPrice.toFixed(2)}`;
      };

      const planPropsData = await resolveCheckoutFeaturedInfo(data, country_code, locale);
      const owner = data?.owner;
      const existsAmountPerHalf = data?.price_per_half > 0;
      const existsAmountPerMonth = data?.price_per_month > 0;
      const existsAmountPerQuarter = data?.price_per_quarter > 0;
      const existsAmountPerYear = data?.price_per_year > 0;
      const hasPayaBleSuscription = existsAmountPerHalf || existsAmountPerMonth || existsAmountPerQuarter || existsAmountPerYear;
      const financingOptionsExists = data?.financing_options?.length > 0;
      const financingOptionsManyMonthsExists = financingOptionsExists && data?.financing_options?.some((l) => l?.monthly_price > 0 && l?.how_many_months > 1);
      const financingOptionsOnePaymentExists = financingOptionsExists && data?.financing_options?.some((l) => l?.monthly_price > 0 && l?.how_many_months === 1);
      const singlePlan = data?.plans?.length > 0 ? data?.plans?.[0] : data;
      const isTotallyFree = !hasPayaBleSuscription && singlePlan?.trial_duration === 0 && !financingOptionsExists;
      const hasSubscriptionMethod = hasPayaBleSuscription || isTotallyFree || singlePlan?.trial_duration_unit > 0;

      const financingOptions = financingOptionsManyMonthsExists
        ? data?.financing_options
          .filter((l) => l?.monthly_price > 0 && l?.how_many_months > 1)
          .sort((a, b) => a.monthly_price - b.monthly_price)
        : [];
      const financingOptionsOnePayment = financingOptionsOnePaymentExists
        ? data?.financing_options
          .filter((l) => l?.monthly_price > 0 && l?.how_many_months === 1)
        : [];

      const relevantInfo = {
        plan_slug: singlePlan?.slug,
        currency: singlePlan?.currency,
        featured_info: planPropsData,
        trial_duration: singlePlan?.trial_duration || 0,
        trial_duration_unit: singlePlan?.trial_duration_unit || '',
        planType,
        show: true,
        isFreeTier: false,
        owner,
      };

      const textInfo = {
        free: translations?.free || 'Free',
        totally_free: translations?.totally_free || 'Totally free',
        free_trial: translations?.free_trial || 'Free trial',
        one_payment: translations?.one_payment || 'One payment',
        monthly_payment: translations?.monthly_payment || 'Monthly payment',
        quarterly_payment: translations?.quarterly_payment || 'Quarterly payment',
        half_yearly_payment: translations?.half_yearly_payment || 'Half yearly payment',
        yearly_payment: translations?.yearly_payment || 'Yearly payment',
        many_months_payment: (qty) => translations?.many_months_payment(qty) || `Payment for ${qty} months`,
        label: {
          free_trial_period: (qty, period) => {
            const periodToLowerCase = period?.toLowerCase();
            return translations?.free_trial_period(qty, periodToLowerCase) || `Free trial for ${qty} ${periodToLowerCase}`;
          },
          free: translations?.free || 'Free',
          monthly: translations?.monthly || 'Monthly',
          quarterly: translations?.quarterly || 'Quarterly',
          half_yearly: translations?.half_yearly || 'Half yearly',
          yearly: translations?.yearly || 'Yearly',
          financing: translations?.financing || 'Financing',
        },
      };
      const trialPlanDescription = isTotallyFree
        ? textInfo.totally_free
        : textInfo.label.free_trial_period(singlePlan?.trial_duration, singlePlan?.trial_duration_unit);

      const onePaymentFinancing = financingOptionsOnePaymentExists ? financingOptionsOnePayment.map((item) => ({
        ...relevantInfo,
        title: textInfo.one_payment,
        price: item?.monthly_price,
        priceText: formatPriceText(item?.monthly_price, item?.currency?.code),
        period: 'ONE_TIME',
        period_label: textInfo.one_payment,
        plan_id: `f-${item?.monthly_price}-${item?.how_many_months}`,
        financing_option_id: item?.id,
        description: translations?.one_payment_description || '',
        how_many_months: item?.how_many_months,
        type: 'PAYMENT',
      })) : [{}];

      const trialPlan = (!financingOptionsExists && !hasPayaBleSuscription) ? {
        ...relevantInfo,
        title: singlePlan?.title ? singlePlan?.title : unSlugifyCapitalize(String(singlePlan?.slug)),
        price: 0,
        priceText: isTotallyFree ? textInfo.free : textInfo.free_trial,
        plan_id: `p-${singlePlan?.trial_duration}-trial`,
        description: trialPlanDescription,
        period: isTotallyFree ? 'FREE' : singlePlan?.trial_duration_unit,
        period_label: trialPlanDescription,
        type: isTotallyFree ? 'FREE' : 'TRIAL',
        isFreeTier: true,
      } : {};

      const monthPlan = monthly && existsAmountPerMonth ? {
        ...relevantInfo,
        title: singlePlan?.title ? singlePlan?.title : textInfo.monthly_payment,
        price: data?.price_per_month,
        pricePerMonth: data?.price_per_month,
        priceText: formatPriceText(data?.price_per_month, singlePlan?.currency?.code),
        plan_id: `p-${data?.price_per_month}`,
        description: translations?.yearly_payment_description || '',
        period: 'MONTH',
        period_label: textInfo.label.monthly,
        type: 'PAYMENT',
      } : {};

      const quarterPlan = quarterly && existsAmountPerQuarter ? {
        ...relevantInfo,
        title: singlePlan?.title ? singlePlan?.title : textInfo.quarterly_payment,
        price: data?.price_per_quarter,
        pricePerMonth: data?.price_per_quarter ? (data.price_per_quarter / 4).toFixed(2) : 0,
        pricePerMonthText: data?.price_per_quarter ? formatPriceText(data.price_per_quarter / 4, data?.currency?.code) : '$0',
        priceText: formatPriceText(data?.price_per_quarter || 0, data?.currency?.code),
        plan_id: `p-${data?.price_per_quarter || 0}`,
        description: translations?.quarterly_payment_description || '',
        period: 'QUARTER',
        period_label: textInfo.label.quarterly,
        type: 'PAYMENT',
        show: false,
      } : {};

      const halfPlan = halfYearly && existsAmountPerHalf ? {
        ...relevantInfo,
        title: singlePlan?.title ? singlePlan?.title : textInfo.half_yearly_payment,
        price: data?.price_per_half,
        pricePerMonth: data?.price_per_half ? (data.price_per_half / 6).toFixed(2) : 0,
        pricePerMonthText: data?.price_per_half ? formatPriceText(data.price_per_half / 6, data?.currency?.code) : '$0',
        priceText: formatPriceText(data?.price_per_half || 0, data?.currency?.code),
        plan_id: `p-${data?.price_per_half || 0}`,
        description: translations?.half_yearly_payment_description || '',
        period: 'HALF',
        period_label: textInfo.label.half_yearly,
        type: 'PAYMENT',
        show: false,
      } : {};

      const yearPlan = yearly && existsAmountPerYear ? {
        ...relevantInfo,
        title: singlePlan?.title ? singlePlan?.title : textInfo.yearly_payment,
        price: data?.price_per_year,
        pricePerMonth: data?.price_per_year ? (data.price_per_year / 12).toFixed(2) : 0,
        pricePerMonthText: data?.price_per_year ? formatPriceText(data.price_per_year / 12, data?.currency?.code) : '$0',
        priceText: formatPriceText(data?.price_per_year || 0, data?.currency?.code),
        plan_id: `p-${data?.price_per_year || 0}`,
        description: translations?.yearly_payment_description || '',
        period: 'YEAR',
        period_label: textInfo.label.yearly,
        type: 'PAYMENT',
      } : {};

      const financingOption = financingOptionsExists ? financingOptions.map((item, index) => {
        const financingTitle = translations.many_months_payment(item?.how_many_months);
        const financingOptionsDescription = translations?.financing_description(item?.monthly_price, item?.how_many_months, currenciesSymbols[item?.currency?.code] || '$');
        const priceFormatted = formatPriceText(item?.monthly_price, item?.currency?.code);
        return ({
          ...relevantInfo,
          financingId: index + 1,
          title: singlePlan?.title ? singlePlan?.title : financingTitle,
          price: item?.monthly_price,
          priceText: `${priceFormatted} x ${item?.how_many_months}`,
          plan_id: `f-${item?.monthly_price}-${item?.how_many_months}`,
          financing_option_id: item?.id,
          description: financingOptionsDescription || '',
          period: 'FINANCING',
          period_label: textInfo.label.financing,
          how_many_months: item?.how_many_months,
          type: 'PAYMENT',
        });
      }) : [{}];

      const planList = [trialPlan, onePaymentFinancing[0], yearPlan, halfPlan, quarterPlan, monthPlan, ...financingOption].filter((plan) => Object.keys(plan).length > 0 && plan.show);
      const paymentList = [onePaymentFinancing[0], yearPlan, monthPlan, trialPlan].filter((plan) => Object.keys(plan).length > 0);
      const financingList = financingOption?.filter((plan) => Object.keys(plan).length > 0);

      resolve({
        ...data,
        title: data?.title || slugToTitle(data?.slug),
        isTotallyFree,
        isTrial: !hasPayaBleSuscription && !financingOptionsExists,
        plans: planList,
        featured_info: planPropsData || [],
        paymentOptions: paymentList,
        financingOptions: financingList,
        hasSubscriptionMethod,
      });
    } catch (error) {
      console.error('Error processing plans:', error);
      reject(error);
    }
  };
  process();
});

/**
 * @param {String} planSlug // Base plan slug to generate list of prices
 * @param {Object} translationsObj // Object with translations
 * @returns {Promise<object>} // Formated object of data with list of prices
 */
export const generatePlan = async (planSlug, translationsObj, country_code) => {
  try {
    const resp = await bc.payment({ country_code }).getPlan(planSlug);
    const data = await processPlans(resp?.data, { country_code }, translationsObj);
    return data;
  } catch (error) {
    console.error('Error generating plan:', error);
    return {};
  }
};

/**
 * Get translations for plan content.
 *
 * @param {Function} t - The translation function
 * @returns {object} - The translations object
 */
export const getTranslations = (t = () => { }) => {
  const translations = {
    one_payment: t('signup:one_payment'),
    free_trial: t('signup:free_trial'),
    monthly_payment: t('signup:monthly_payment'),
    quarterly_payment: t('signup:quarterly_payment'),
    half_yearly_payment: t('signup:half_yearly_payment'),
    yearly_payment: t('signup:yearly_payment'),
    free: t('signup:free'),
    totally_free: t('signup:totally_free'),
    free_trial_period: (qty, period) => {
      const periodValue = period?.toLowerCase();
      const singularTranslation = {
        day: t('common:word-connector.day'),
        week: t('common:word-connector.week'),
        month: t('common:word-connector.month'),
        year: t('common:word-connector.year'),
      };
      const pluralTranslation = {
        day: t('common:word-connector.days'),
        week: t('common:word-connector.weeks'),
        month: t('common:word-connector.months'),
        year: t('common:word-connector.years'),
      };
      const periodText = qty > 1 ? pluralTranslation[periodValue] : singularTranslation[periodValue];
      return t('signup:info.free-trial-period', { qty, period: periodText });
    },
    one_payment_description: t('signup:one_payment_description'),
    monthly_payment_description: t('signup:monthly_payment_description'),
    quarterly_payment_description: t('signup:quarterly_payment_description'),
    half_yearly_payment_description: t('signup:half_yearly_payment_description'),
    yearly_payment_description: t('signup:yearly_payment_description'),
    financing_description: (price, months, currency) => t('signup:financing_many_months_description', { monthly_price: price, many_months: months, currency }),
    monthly: t('signup:info.monthly'),
    quarterly: t('signup:info.quarterly'),
    half_yearly: t('signup:info.half-yearly'),
    yearly: t('signup:info.yearly'),
    financing: t('signup:info.financing'),
    many_months_payment: (qty) => t('signup:many_months_payment', { qty }),
  };
  return translations;
};

/**
 * Get the suggested plan based on the provided slug.
 *
 * @param {string} slug - Original plan slug
 * @param {object} translations - Translations for plan content (optional)
 * @param {boolean} ignoreProcessPlans - Whether to ignore processing the plans (optional)
 * @returns {Promise<object>} - The suggested with formated data data.
 */
export const getSuggestedPlan = async (slug, translations = {}, ignoreProcessPlans = false, country_code) => {
  try {
    const offers = await getPlanOffers({
      originalPlan: slug,
      countryCode: country_code,
    });

    if (!offers?.length) {
      return ignoreProcessPlans ? [] : ({
        status_code: 404,
        detail: 'No suggested plan found',
      });
    }

    if (ignoreProcessPlans) {
      return offers;
    }

    const originalPlan = offers[0]?.original_plan;
    const dataForOriginPlan = originalPlan?.slug ? await processPlans(originalPlan, {
      quarterly: false,
      halfYearly: false,
      planType: 'original',
      country_code,
    }, translations) : {};

    const processedSuggestedPlans = await Promise.all(offers.map(async (offer) => {
      const suggestedPlan = offer?.suggested_plan;
      if (!suggestedPlan?.slug) return null;
      const dataForSuggestedPlan = await processPlans(suggestedPlan, {
        quarterly: false,
        halfYearly: false,
        planType: 'suggested',
        country_code,
      }, translations);
      return {
        ...dataForSuggestedPlan,
        originData: suggestedPlan,
      };
    }));
    const suggestedPlans = processedSuggestedPlans.filter(Boolean);

    return ({
      plans: {
        original_plan: {
          ...dataForOriginPlan,
          originData: originalPlan,
        },
        suggested_plan: suggestedPlans[0] || {},
        suggested_plans: suggestedPlans,
      },
      details: offers[0]?.details,
      title: offers[0]?.details?.title,
      offers,
    });
  } catch (err) {
    return err?.response?.data;
  }
};

/**
 * @param {String} planSlug Original plan slug
 * @param {Function} t Translation function
 * @returns {Promise<object>} Formated original and suggested plan data
 */
export const fetchSuggestedPlan = async (planSlug, translationsObj = {}, version = 'default', country_code) => {
  try {
    const suggestedPlanData = await getSuggestedPlan(planSlug, translationsObj, false, country_code);
    const suggestedPlans = suggestedPlanData?.plans?.suggested_plans || [];
    const suggestedPlanItems = suggestedPlans.flatMap((plan) => plan?.plans || []);

    if (version === 'default') {
      if (suggestedPlanData?.status_code === 404 || suggestedPlans.length === 0) {
        const originalPlanData = await generatePlan(planSlug, translationsObj, country_code);
        return {
          plans: {
            original_plan: originalPlanData,
            suggested_plan: {},
            suggested_plans: [],
          },
          details: {},
          title: originalPlanData?.title || '',
          planList: [...originalPlanData?.plans || []],
        };
      }
      return {
        ...suggestedPlanData,
        planList: [
          ...suggestedPlanData?.plans?.original_plan?.plans || [],
          ...suggestedPlanItems,
        ],
      };
    }
    if (version === 'mkt_plans') {
      if (suggestedPlanData?.status_code === 404 || suggestedPlans.length === 0) {
        const originalPlanData = await generatePlan(planSlug, translationsObj, country_code);
        return {
          ...originalPlanData,
          planList: originalPlanData?.plans || [],
          plans: {
            original_plan: originalPlanData,
            suggested_plan: {},
            suggested_plans: [],
          },
          details: {},
          title: originalPlanData?.title || '',
        };
      }
      const originalPlanProps = suggestedPlanData.plans?.original_plan || {};
      const suggestedPlanProps = suggestedPlanData.plans?.suggested_plan || {};
      const originalPlan = originalPlanProps?.plans || [];
      const formatedPlanData = {
        planList: originalPlan,
        plans: {
          original_plan: originalPlanProps,
          suggested_plan: suggestedPlanProps,
          suggested_plans: suggestedPlans,
        },
        slug: originalPlanProps.slug || '',
        financingOptions: originalPlanProps?.financingOptions || [],
        paymentOptions: originalPlanProps?.paymentOptions || [],
      };

      return formatedPlanData;
    }
    return {
      ...suggestedPlanData,
      planList: [
        ...suggestedPlanData?.plans?.original_plan?.plans || [],
        ...suggestedPlanItems,
      ],
    };
  } catch (error) {
    console.error(error);
    return {};
  }
};

/**
 * @typedef {Object} PlanExistenceObject
 * @property {object} basePlan - Original plan
 * @property {object} suggestedPlan - Suggested plan
 * @property {boolean} hasBasePlan - Indicates if the base plan is active.
 * @property {boolean} hasASuggestedPlan - Indicates if a suggested plan is active.
 */
/**
 * @param {Array} subscriptions List of subscriptions of user
 * @param {String} plan Base plan slug
 * @returns {Promise<PlanExistenceObject>}
 */
export const validatePlanExistence = async (subscriptions, plan = '') => {
  const planSlug = plan || BASE_PLAN;
  try {
    const offers = await getSuggestedPlan(planSlug, {}, true);
    const offerList = Array.isArray(offers) ? offers : [];
    const basePlan = offerList[0]?.original_plan || {};
    const suggestedPlans = offerList.map((offer) => offer?.suggested_plan).filter((item) => item?.slug);
    const suggestedPlan = suggestedPlans[0] || {};

    const hasBasePlan = subscriptions.some((s) => s?.plans?.[0]?.slug === basePlan?.slug);
    const hasASuggestedPlan = suggestedPlans.some((item) => (
      subscriptions.some((s) => s?.plans?.[0]?.slug === item?.slug)
    ));
    const hasAllSuggestedPlans = suggestedPlans.length > 0 && suggestedPlans.every((item) => (
      subscriptions.some((s) => s?.plans?.[0]?.slug === item?.slug)
    ));

    return {
      basePlan,
      suggestedPlan,
      suggestedPlans,
      originalPlanSlug: planSlug,
      hasBasePlan,
      hasASuggestedPlan,
      hasAllSuggestedPlans,
      allSubscriptions: subscriptions,
    };
  } catch (error) {
    return {
      basePlan: {},
      suggestedPlan: {},
      suggestedPlans: [],
      originalPlanSlug: planSlug,
      hasBasePlan: false,
      hasASuggestedPlan: false,
      hasAllSuggestedPlans: false,
      allSubscriptions: subscriptions,
    };
  }
};

/**
 * @returns {Promise<object>} // List of user subscriptions
 */
export const getSubscriptions = () => bc.payment({
  status: 'ACTIVE,FREE_TRIAL,FULLY_PAID,CANCELLED,PAYMENT_ISSUE',
}).subscriptions()
  .then(({ data }) => {
    const planFinancing = data.plan_financings.length > 0 ? data.plan_financings : [];
    const planSubscriptions = data.subscriptions.length > 0 ? data.subscriptions : [];

    const allPlans = [...planFinancing, ...planSubscriptions];

    return allPlans;
  });

/**
 * This function requires the user to be logged in.
 *
 * @returns {Promise<object>} // List of subscriptions (Plan financing and subscriptions)
 */
export const getAllMySubscriptions = async () => {
  try {
    const resp = await bc.payment().subscriptions();
    const data = resp?.data;

    const planFinancings = data?.plan_financings?.length > 0 ? data?.plan_financings : [];
    const subscriptions = data?.subscriptions?.length > 0 ? data?.subscriptions : [];
    const allSubscriptions = [...planFinancings, ...subscriptions];

    return allSubscriptions;
  } catch (error) {
    console.error(error);
    return [];
  }
};
