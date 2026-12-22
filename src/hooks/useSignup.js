/* eslint-disable camelcase */
/* eslint-disable no-unsafe-optional-chaining */
import { useSelector } from 'react-redux';
import useTranslation from 'next-translate/useTranslation';
import { useRouter } from 'next/router';
import signupAction from '../store/actions/signupAction';
import bc from '../services/breathecode';
import {
  formatPrice,
  getDiscountedPrice,
  getNextDateInMonths,
  getQueryString,
  getStorageItem,
  getToken,
  getBrowserInfo,
  slugToTitle,
  unSlugifyCapitalize,
  parseAddOnIdsFromQuery,
  pickConversionInfo,
} from '../utils';
import { currenciesSymbols, BASE_PLAN, SILENT_CODE } from '../utils/variables';
import { reportDatalayer } from '../utils/requests';
import normalizeCheckoutBullets from '../utils/normalizeCheckoutBullets';
import { getPlanOffers } from '../lib/planOffers';
import { usePersistent } from './usePersistent';
import useSession from './useSession';
import useAuth from './useAuth';
import useCustomToast from './useCustomToast';

const useSignup = () => {
  const { isAuthenticated } = useAuth();
  const { userSession, location } = useSession();
  const state = useSelector((sl) => sl.signupReducer);
  const {
    setLoader,
    setCheckingData,
    setPaymentMethods,
    toggleIfEnrolled,
    setService,
    setSelfAppliedCoupon,
    setPaymentStatus,
    setIsSubmittingPayment,
    setDeclinedPayment,
  } = signupAction();
  const [, setSubscriptionProcess] = usePersistent('subscription-process', null);
  const { t } = useTranslation('signup');
  const { createToast } = useCustomToast({ toastId: 'error-payment-transaction' });
  const router = useRouter();
  const { locale } = router;
  const redirect = getStorageItem('redirect');
  const redirectedFrom = getStorageItem('redirected-from');
  const couponsQuery = getQueryString('coupons');
  const addOnsSimple = getQueryString('add_ons');
  const teamSeatsQuery = getQueryString('team_seats');
  const countryCodeQueryString = getQueryString('country_code');

  const addOnsIds = parseAddOnIdsFromQuery(addOnsSimple);

  const defaultPlan = process.env.BASE_PLAN || 'basic';
  const country_code = countryCodeQueryString || location?.countryShort;
  const hasSessionToken = Boolean(getQueryString('token') || getToken());
  const canRequestPaymentData = hasSessionToken || isAuthenticated;

  const subscriptionStatusDictionary = {
    PREPARING_FOR_COHORT: 'PREPARING_FOR_COHORT',
  };

  const nextMonthText = getNextDateInMonths(1).translation[locale];

  const {
    stepIndex,
    checkingData,
    planData,
    selectedPlan,
    paymentStatus,
    isSubmittingPayment,
    selectedPlanAddons,
  } = state;

  const isPaymentIdle = paymentStatus === 'idle';

  const getPaymentSuccessReturnUrl = ({
    planSlug, cohortId, subscriptionId, planFinancingId,
  } = {}) => {
    const params = new URLSearchParams();
    if (planSlug) params.set('plan', planSlug);
    if (cohortId) params.set('cohort', cohortId);
    if (subscriptionId) params.set('subscription_id', subscriptionId);
    if (planFinancingId) params.set('plan_financing_id', planFinancingId);
    const qs = params.toString();
    return `${window.location.origin}/payment-success${qs ? `?${qs}` : ''}`;
  };

  const stepsEnum = {
    CONTACT: 1,
    PAYMENT: 2,
    SUMMARY: 3,
  };

  const isFirstStep = stepIndex === stepsEnum.CONTACT; // Contact
  const isSecondStep = stepIndex === stepsEnum.PAYMENT; // Payment
  const isThirdStep = stepIndex === stepsEnum.SUMMARY; // Summary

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

  const getLegacyCheckoutFeaturedInfo = async (planSlug, fallbackFeaturedInfo) => {
    if (typeof window === 'undefined') return fallbackFeaturedInfo;

    const localeToUse = locale || 'en';
    try {
      const response = await fetch(`/locales/${localeToUse}/plans/${planSlug}.json`);
      if (!response.ok) return fallbackFeaturedInfo;

      const planTranslation = await response.json();
      const checkoutFeatures = planTranslation?.info?.checkout_features;

      return Array.isArray(checkoutFeatures) ? checkoutFeatures : fallbackFeaturedInfo;
    } catch (error) {
      return fallbackFeaturedInfo;
    }
  };

  const resolveCheckoutFeaturedInfo = async (planInfo) => {
    if (Array.isArray(planInfo?.features) && planInfo.features.length > 0) {
      return normalizeCheckoutBullets(planInfo.features);
    }

    const slug = encodeURIComponent(planInfo?.slug);
    const resp = await bc.payment({ country_code }).getServiceItemsByPlan(slug);
    if (!resp) {
      throw new Error('The plan does not exist');
    }

    const legacyInfo = await getLegacyCheckoutFeaturedInfo(planInfo?.slug, resp?.data);
    return normalizeCheckoutBullets(legacyInfo);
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
 * @returns {Promise<object>} - The processed plans data
 */
  const processPlans = async (data, {
    monthly = true,
    quarterly = true,
    halfYearly = true,
    yearly = true,
    planType = '',
  } = {}) => {
    try {
      const featuredInfo = await resolveCheckoutFeaturedInfo(data);
      const owner = data?.owner;

      const existsAmountPerHalf = data?.price_per_half > 0;
      const existsAmountPerMonth = data?.price_per_month > 0;
      const existsAmountPerQuarter = data?.price_per_quarter > 0;
      const existsAmountPerYear = data?.price_per_year > 0;

      const hasPayaBleSuscription = existsAmountPerHalf || existsAmountPerMonth || existsAmountPerQuarter || existsAmountPerYear;
      const financingOptionsExists = data?.financing_options?.length > 0;

      const singlePlan = data?.plans?.length > 0 ? data?.plans?.[0] : data;
      const isTotallyFree = !hasPayaBleSuscription && singlePlan?.trial_duration === 0 && !financingOptionsExists;
      const hasSubscriptionMethod = hasPayaBleSuscription || isTotallyFree || singlePlan?.trial_duration_unit > 0;

      const financingOptions = data?.financing_options?.filter((l) => l.monthly_price > 0 && l.how_many_months > 1)
        .sort((a, b) => a.monthly_price - b.monthly_price) || [];
      const financingOptionsOnePayment = data?.financing_options?.filter((l) => l?.monthly_price > 0 && l?.how_many_months === 1) || [];

      const relevantInfo = {
        plan_slug: singlePlan?.slug,
        currency: singlePlan?.currency,
        featured_info: featuredInfo,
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

      // plan_id seems to be a manually designed pattern none related to the database id
      const onePaymentFinancing = financingOptionsOnePayment.map((item) => ({
        ...relevantInfo,
        title: textInfo.one_payment,
        price: item?.monthly_price,
        priceText: `${currenciesSymbols[item?.currency?.code] || '$'}${item?.monthly_price}`,
        period: 'ONE_TIME',
        period_label: textInfo.one_payment,
        plan_id: `f-${item?.monthly_price}-${item?.how_many_months}`,
        financing_option_id: item?.id,
        description: translations?.one_payment_description || '',
        how_many_months: item?.how_many_months,
        type: 'PAYMENT',
      }));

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
        priceText: `${currenciesSymbols[singlePlan?.currency?.code] || '$'}${data?.price_per_month}`,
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
        pricePerMonthText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_quarter ? (data.price_per_quarter / 4).toFixed(2) : 0}`,
        priceText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_quarter || 0}`,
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
        pricePerMonthText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_half ? (data.price_per_half / 6).toFixed(2) : 0}`,
        priceText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_half || 0}`,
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
        pricePerMonthText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_year ? (data.price_per_year / 12).toFixed(2) : 0}`,
        priceText: `${currenciesSymbols[data?.currency?.code] || '$'}${data?.price_per_year || 0}`,
        plan_id: `p-${data?.price_per_year || 0}`,
        description: translations?.yearly_payment_description || '',
        period: 'YEAR',
        period_label: textInfo.label.yearly,
        type: 'PAYMENT',
      } : {};

      const financingOption = financingOptions.map((item, index) => {
        const financingTitle = translations.many_months_payment(item?.how_many_months);
        const financingOptionsDescription = translations?.financing_description(item?.monthly_price, item?.how_many_months, currenciesSymbols[item?.currency?.code] || '$');
        return ({
          ...relevantInfo,
          financingId: index + 1,
          title: singlePlan?.title ? singlePlan?.title : financingTitle,
          price: item?.monthly_price,
          priceText: `${currenciesSymbols[item?.currency?.code] || '$'}${item?.monthly_price} x ${item?.how_many_months}`,
          plan_id: `f-${item?.monthly_price}-${item?.how_many_months}`,
          financing_option_id: item?.id,
          description: financingOptionsDescription || '',
          period: 'FINANCING',
          period_label: textInfo.label.financing,
          how_many_months: item?.how_many_months,
          type: 'PAYMENT',
        });
      });

      const parseAddOnsQuery = (queryValue) => {
        if (!queryValue || typeof queryValue !== 'string') return [];
        return queryValue
          .split(',')
          .map((token) => token.trim())
          .filter((token) => token.length > 0)
          .map((token) => {
            const [idStr, qtyStr] = token.split(':');
            const addOnId = Number(idStr);
            const qtyParsed = Number(qtyStr);
            const qty = Number.isFinite(qtyParsed) && qtyParsed > 0 ? qtyParsed : 1;
            return { addOnId, qty };
          })
          .filter((it) => Number.isFinite(it.addOnId) && it.addOnId > 0 && Number.isFinite(it.qty) && it.qty > 0);
      };

      const computeMonthlyAddOnSum = (planObj, selections) => {
        const list = Array.isArray(planObj?.add_ons) ? planObj.add_ons : [];
        if (!list.length || !selections.length) return 0;
        return selections.reduce((acc, sel) => {
          const match = list.find((ao) => ao?.id === sel.addOnId);
          if (!match) return acc;
          const unit = Number(match?.price_per_unit) || 0;
          return acc + (unit * sel.qty);
        }, 0);
      };

      const selections = parseAddOnsQuery(addOnsSimple);
      const extraMonthly = computeMonthlyAddOnSum(data, selections);

      const applyAddOnsToPlan = (planItem) => {
        if (!planItem || Object.keys(planItem).length === 0) return planItem;
        const symbol = currenciesSymbols[planItem?.currency?.code || data?.currency?.code] || '$';
        const months = Number(planItem?.how_many_months) || 1;
        const added = extraMonthly;
        if (!added) return planItem;

        const newPrice = Number(planItem?.price || 0) + added;
        const updated = {
          ...planItem,
          price: newPrice,
        };

        if (planItem?.period === 'FINANCING') updated.priceText = `${symbol}${newPrice} x ${months}`;
        else updated.priceText = `${symbol}${newPrice}`;
        return updated;
      };

      const planListBase = [trialPlan, onePaymentFinancing[0], yearPlan, halfPlan, quarterPlan, monthPlan, ...financingOption]
        .filter((plan) => plan && Object.keys(plan).length > 0 && plan.show);
      const paymentListBase = [onePaymentFinancing[0], yearPlan, monthPlan, trialPlan]
        .filter((plan) => plan && Object.keys(plan).length > 0);
      const financingListBase = financingOption?.filter((plan) => plan && Object.keys(plan).length > 0);

      const planList = extraMonthly > 0 ? planListBase.map(applyAddOnsToPlan) : planListBase;
      const paymentList = extraMonthly > 0 ? paymentListBase.map(applyAddOnsToPlan) : paymentListBase;
      const financingList = extraMonthly > 0 ? financingListBase.map(applyAddOnsToPlan) : financingListBase;

      return {
        ...data,
        title: data?.title || slugToTitle(data?.slug),
        isTotallyFree,
        isTrial: !hasPayaBleSuscription && !financingOptionsExists,
        plans: planList,
        featured_info: featuredInfo || [],
        paymentOptions: paymentList,
        financingOptions: financingList,
        hasSubscriptionMethod,
      };
    } catch (error) {
      console.error('Error processing plans:', error);
      return error;
    }
  };

  /**
 * @param {String} planSlug // Base plan slug to generate list of prices
 * @returns {Promise<object>} // Formated object of data with list of prices
 */
  const generatePlan = async (planSlug) => {
    try {
      const resp = await bc.payment({ country_code }).getPlan(planSlug);
      const data = await processPlans(resp?.data);
      return data;
    } catch (error) {
      console.error('Error generating plan:', error);
      return {};
    }
  };

  /**
 * Get the suggested plan based on the provided slug.
 *
 * @param {string} slug - Original plan slug
 * @param {boolean} ignoreProcessPlans - Whether to ignore processing the plans (optional)
 * @returns {Promise<object>} - The suggested with formated data data.
 */
  const getSuggestedPlan = async (slug, ignoreProcessPlans = false) => {
    try {
      const offers = await getPlanOffers({
        originalPlan: slug,
        countryCode: country_code,
      });

      if (!offers?.length) {
        return ignoreProcessPlans ? [] : null;
      }

      if (ignoreProcessPlans) {
        return offers;
      }

      const originalPlan = offers[0]?.original_plan;
      const dataForOriginPlan = originalPlan?.slug ? await processPlans(originalPlan, {
        quarterly: false,
        halfYearly: false,
        planType: 'original',
      }) : {};

      const processedSuggestedPlans = await Promise.all(offers.map(async (offer) => {
        const suggestedPlan = offer?.suggested_plan;
        if (!suggestedPlan?.slug) return null;
        const dataForSuggestedPlan = await processPlans(suggestedPlan, {
          quarterly: false,
          halfYearly: false,
          planType: 'suggested',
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
 * @param {String} version Version of the component
 * @returns {Promise<object>} Formated original and suggested plan data
 */
  const handleSuggestedPlan = async (planSlug, version = 'default') => {
    try {
      const suggestedPlanData = await getSuggestedPlan(planSlug);
      const suggestedPlans = suggestedPlanData?.plans?.suggested_plans || [];
      const suggestedPlanItems = suggestedPlans.flatMap((plan) => plan?.plans || []);

      if (version === 'default') {
        if (!suggestedPlanData || suggestedPlans.length === 0) {
          const originalPlanData = await generatePlan(planSlug);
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
        if (!suggestedPlanData || suggestedPlans.length === 0) {
          const originalPlanData = await generatePlan(planSlug);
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
 * @param {Array} subscriptions List of subscriptions of user
 * @param {String} plan Base plan slug
 * @returns {Promise<PlanExistenceObject>}
 */
  const validatePlanExistence = async (subscriptions, plan = '') => {
    const planSlug = plan || BASE_PLAN;
    try {
      const offers = await getSuggestedPlan(planSlug, true);
      const offerList = Array.isArray(offers) ? offers : [];
      let basePlan = offerList[0]?.original_plan;
      if (!basePlan?.slug) {
        const resp = await bc.payment({ country_code }).getPlan(planSlug);
        basePlan = resp?.data || {};
      }
      const suggestedPlans = offerList.map((offer) => offer?.suggested_plan).filter((suggested) => suggested?.slug);
      const suggestedPlan = suggestedPlans[0] || {};

      const hasBasePlan = subscriptions.some((s) => s?.plans?.[0]?.slug === basePlan?.slug);
      const hasASuggestedPlan = suggestedPlans.some((suggested) => (
        subscriptions.some((s) => s?.plans?.[0]?.slug === suggested?.slug)
      ));
      const hasAllSuggestedPlans = suggestedPlans.length > 0 && suggestedPlans.every((suggested) => (
        subscriptions.some((s) => s?.plans?.[0]?.slug === suggested?.slug)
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

  const handlePayment = async (data, paymentMethod = null, disableRedirects = false, planContext = null) => {
    const plan = planContext || selectedPlan;
    const manyInstallmentsExists = plan?.how_many_months > 0 || plan?.period === 'FINANCING';
    const isTtrial = ['FREE', 'TRIAL'].includes(plan?.type);

    const getRequests = () => {
      if (!isTtrial) {
        return {
          type: data?.type || checkingData?.type,
          token: data?.token || checkingData?.token,
          how_many_installments: data?.installments || plan?.how_many_months || undefined,
          chosen_period: manyInstallmentsExists ? undefined : (plan?.period || 'HALF'),
          coupons: checkingData?.coupons,
          add_ons: (checkingData?.add_ons || []).filter((ao) => addOnsIds.includes(ao?.id)),
          ...(plan?.financing_option_id != null ? { financing_option_id: plan.financing_option_id } : {}),
          ...(paymentMethod?.id != null ? { payment_method_id: paymentMethod.id } : {}),
          ...(paymentMethod?.provider_settings?.stripe_payment_method_types?.length > 0 ? {
            return_url: getPaymentSuccessReturnUrl({
              planSlug: plan?.plan_slug,
              cohortId: getQueryString('cohort'),
            }),
            cancel_url: `${window.location.origin}${router.asPath}`,
          } : {}),
        };
      }
      return {
        type: data?.type || checkingData?.type,
        token: data?.token || checkingData?.token,
      };
    };

    try {
      const requests = getRequests();
      const response = await bc.payment().pay({
        country_code,
        ...requests,
        conversion_info: pickConversionInfo(userSession),
      });

      const transactionData = response.data;

      if (transactionData?.checkout_url) {
        return transactionData;
      }

      if (transactionData?.status === 'FULFILLED') {
        setSubscriptionProcess({
          status: subscriptionStatusDictionary.PREPARING_FOR_COHORT,
        });

        let currency = 'USD';
        let simplePlans = [];
        if (planData) {
          if (planData?.currency?.code) currency = planData.currency.code;
          const { service_items, ...restOfPlan } = planData;
          simplePlans = [{ plan: restOfPlan }];
        }

        const adaptedItems = simplePlans.map((planObj) => ({
          item_id: planObj.plan.slug,
          item_name: planObj.plan.slug,
          price: transactionData?.amount || 0,
          quantity: 1,
          item_category: 'subscription',
          subscription_period: plan?.period_label || 'one-time',
        }));
        reportDatalayer({
          dataLayer: {
            event: 'purchase',
            transaction_id: transactionData?.id,
            value: transactionData?.amount || 0,
            currency,
            payment_type: 'Credit card',
            plan: plan?.plan_slug || transactionData?.plan?.slug || defaultPlan,
            period_label: plan?.period_label || 'one-time',
            items: adaptedItems,
            conversion_info: userSession,
            agent: getBrowserInfo(),
          },
        });

        if (!disableRedirects) {
          const cohortInCheckout = getQueryString('cohort');
          // Cohort checkout must stay in the enrollment flow (Summary / payment-success),
          // not jump to an external callback URL.
          if (cohortInCheckout) {
            localStorage.removeItem('redirect');
            localStorage.removeItem('redirected-from');
          } else if ((redirect && redirect?.length > 0) || (redirectedFrom && redirectedFrom.length > 0)) {
            router.push(redirect || redirectedFrom);
            localStorage.removeItem('redirect');
            localStorage.removeItem('redirected-from');
          } else {
            router.push('/choose-program');
          }
        }

        if (transactionData === undefined || transactionData.status >= 400) {
          createToast({
            position: 'top',
            title: t('alert-message:payment-error'),
            status: 'error',
            duration: 7000,
            isClosable: true,
          });
        }
      }

      const couponData = await bc.payment().getMyCoupon();
      if (couponData?.data?.length > 0) {
        reportDatalayer({
          dataLayer: {
            event: 'plan_coupon_create',
            coupon_data: couponData?.data[0],
          },
        });
      }

      return transactionData;
    } catch (error) {
      console.error('Error handling payment bc.payment().pay', error);
      return error;
    }
  };

  const handleCoinbasePayment = async (_data, paymentMethod = null) => {
    const manyInstallmentsExists = selectedPlan?.how_many_months > 0 || selectedPlan?.period === 'FINANCING';
    const isTtrial = ['FREE', 'TRIAL'].includes(selectedPlan?.type);
    if (isTtrial) {
      createToast({
        position: 'top',
        title: t('common:error'),
        description: t('signup:free-trial-no-crypto'),
        status: 'warning',
        duration: 5000,
        isClosable: true,
      });
      setIsSubmittingPayment(false);
      return null;
    }
    const getRequests = () => {
      if (!isTtrial) {
        return {
          type: checkingData?.type,
          token: checkingData?.token,
          how_many_installments: selectedPlan?.how_many_months || undefined,
          chosen_period: manyInstallmentsExists ? undefined : (selectedPlan?.period || 'HALF'),
          coupons: checkingData?.coupons,
          add_ons: (checkingData?.add_ons || []).filter((ao) => addOnsIds.includes(ao?.id)),
          ...(selectedPlan?.financing_option_id != null ? { financing_option_id: selectedPlan.financing_option_id } : {}),
          ...(paymentMethod?.id != null ? { payment_method_id: paymentMethod.id } : {}),
          return_url: getPaymentSuccessReturnUrl({
            planSlug: selectedPlan?.plan_slug,
            cohortId: getQueryString('cohort'),
          }),
        };
      }
      return null;
    };
    try {
      const requestBody = getRequests();
      const response = await bc.payment().pay({
        country_code,
        ...requestBody,
        conversion_info: pickConversionInfo(userSession),
      });
      return response;
    } catch (error) {
      console.error('Error creating Coinbase charge:', error);
      setIsSubmittingPayment(false);
      return error;
    }
  };

  const getChecking = async (plansData, planAddonsOverride) => {
    const src = (addOnsSimple || '').trim();
    let addOnsArray = [];
    if (src) {
      // Parse add_on ids and optional quantities from QS: "add_ons=40,41:2"
      const tokens = src.split(',')
        .map((tok) => tok.trim())
        .filter((tok) => tok.length > 0);

      const addOnSelections = tokens.map((tok) => {
        const [idStr, qtyStr] = tok.split(':');
        const addOnId = Number(idStr);
        const qtyParsed = Number(qtyStr);
        const how_many = Number.isFinite(qtyParsed) && qtyParsed > 0 ? qtyParsed : 1;
        return { addOnId, how_many };
      }).filter((sel) => Number.isFinite(sel.addOnId) && sel.addOnId > 0 && Number.isFinite(sel.how_many) && sel.how_many > 0);

      // Map add_on.id -> service.id to comply with backend contract for service_items
      const list = Array.isArray(plansData?.add_ons) ? plansData.add_ons : [];
      addOnsArray = addOnSelections.map((sel) => {
        const match = list.find((ao) => ao?.id === sel.addOnId);
        const serviceId = match?.service?.id;
        return { service: Number(serviceId), how_many: sel.how_many };
      }).filter((it) => Number.isFinite(it.service) && it.service > 0 && Number.isFinite(it.how_many) && it.how_many > 0);
    }

    const planAddons = Array.isArray(planAddonsOverride) ? planAddonsOverride : selectedPlanAddons;
    const teamSeats = Number(teamSeatsQuery);

    const checkingBody = {
      type: 'PREVIEW',
      plans: [plansData?.slug],
      plan_addons: Array.isArray(planAddons) && planAddons.length > 0 ? planAddons : undefined,
      coupons: couponsQuery ? [couponsQuery] : undefined,
      country_code,
      service_items: addOnsArray,
      team_seats: Number.isInteger(teamSeats) && teamSeats > 0 ? teamSeats : undefined,
    };

    try {
      const response = await bc.payment().checking(checkingBody);
      const { data } = response;

      const currentPlan = data?.plans?.[0];
      const planSlug = encodeURIComponent(currentPlan?.slug);
      const finalData = await generatePlan(planSlug);

      // Remove plan id to avoid conflict with the plan id in the checking data
      delete finalData.id;

      if (response.status < 400) {
        const rawCoupons = Array.isArray(data?.coupons) ? data.coupons : [];
        const normalizedCoupons = rawCoupons
          .map((coup) => (typeof coup === 'string' ? coup : coup?.slug))
          .filter((slug) => typeof slug === 'string' && slug.length > 0);

        const merged = {
          ...data,
          ...finalData,
        };

        const result = {
          ...merged,
          coupons: normalizedCoupons,
          coupons_detail: rawCoupons,
          checking_raw: data,
        };

        setCheckingData(result);
        return result;
      }
      return response;
    } catch (error) {
      if (error?.status === 400) {
        toggleIfEnrolled(true);
      } else {
        console.err(error);
      }
      return error;
    }
  };

  const handleServiceToConsume = (data) => {
    const discountRatio = data?.discount_ratio;
    const bundleSize = data?.bundle_size;
    const pricePerUnit = data?.price_per_unit;
    const maxItems = data?.max_items;
    const maxNumItems = Math.floor(maxItems / bundleSize);
    const allItems = [];

    const consumableTypes = {
      mentorship: 'mentorship sessions',
      event: 'events',
      compilation: 'compilations',
    };

    for (let num = 1; num <= maxNumItems; num += 1) {
      const numItems = num * bundleSize;

      if (numItems % bundleSize === 0) {
        const price = getDiscountedPrice({
          numItems, maxItems, discountRatio, bundleSize, pricePerUnit, startDiscountFrom: 1,
        });

        allItems.push({
          id: num,
          slug: `${numItems}-${data?.serviceInfo?.type}`,
          title: `${numItems} ${consumableTypes[data?.serviceInfo?.type]}`,
          qty: numItems,
          pricePerUnit: price.discounted / numItems,
          price: price.original,
          priceText: formatPrice(price.discounted, true),
          priceDiscounted: price.discounted,
          type: 'CONSUMABLE',
        });
      }
    }
    setService({
      ...data,
      list: allItems,
    });
  };

  const getPaymentMethods = async (ownerId, planSlug) => {
    try {
      if (canRequestPaymentData && ownerId) {
        setLoader('paymentMethods', true);
        const query = {
          academy_id: ownerId,
          lang: router.locale,
          country_code,
        };
        if (planSlug) {
          query.plan = planSlug;
        }
        const resp = await bc.payment(query).getpaymentMethods();
        if (resp.status < 400) {
          setPaymentMethods(resp.data);
        }
        setLoader('paymentMethods', false);
      }
    } catch (e) {
      console.log(e);
      setLoader('paymentMethods', false);
    }
  };

  const getSavedCard = async (ownerId) => {
    try {
      if (canRequestPaymentData && ownerId) {
        const resp = await bc.payment({ academy: ownerId }).getSavedCard();
        if (resp.status < 400 && resp.data?.has_payment_method) {
          const { data } = resp;
          return data;
        }
      }
      return null;
    } catch (e) {
      console.log('Error getting saved card:', e);
      createToast({
        position: 'top',
        title: t('error'),
        description: t('error-loading-saved-card'),
        status: 'error',
        duration: 5000,
        isClosable: true,
      });
      return null;
    }
  };

  const getPaymentText = () => {
    const planIsNotTrial = selectedPlan?.type !== 'TRIAL';
    const period = selectedPlan?.period;
    if (planIsNotTrial) {
      if (period === 'FINANCING') {
        const totalAmount = selectedPlan?.price * selectedPlan?.how_many_months;
        return t('info.will-pay-month', {
          price: selectedPlan?.price,
          qty_months: selectedPlan?.how_many_months,
          total_amount: Math.round(totalAmount * 100) / 100,
        });
      }
      if (
        selectedPlan?.financing_options?.length > 0
        && selectedPlan?.financing_options[0]?.monthly_price > 0
        && selectedPlan?.financing_options[0]?.how_many_months === 1
      ) {
        const totalAmount = selectedPlan?.financing_options[0]?.monthly_price * selectedPlan?.financing_options[0]?.how_many_months;
        return t('info.will-pay-month', {
          price: selectedPlan?.financing_options[0]?.monthly_price,
          qty_months: selectedPlan?.financing_options[0]?.how_many_months,
          total_amount: Math.round(totalAmount * 100) / 100,
        });
      }
      if (
        selectedPlan?.financing_options?.length > 0
        && selectedPlan?.financing_options[0]?.monthly_price > 0
        && selectedPlan?.financing_options[0]?.how_many_months > 0
      ) {
        const totalAmount = selectedPlan?.financing_options[0]?.monthly_price * selectedPlan?.financing_options[0]?.how_many_months;
        return t('info.will-pay-monthly', {
          price: selectedPlan?.financing_options[0]?.monthly_price,
          qty_months: selectedPlan?.financing_options[0]?.how_many_months,
          total_amount: Math.round(totalAmount * 100) / 100,
          next_month: nextMonthText,
        });
      }

      if (
        selectedPlan?.financing_options?.length > 0
        && selectedPlan?.financing_options[0]?.monthly_price > 0
        && selectedPlan?.financing_options[0]?.how_many_months === 0
      ) return t('info.will-pay-now', { price: selectedPlan?.financing_options[0]?.monthly_price });

      const periodPayments = {
        MONTH: t('info.will-pay-per-month', { price: selectedPlan?.price }),
        QUARTER: t('info.will-pay-per-quarter', { price: selectedPlan?.price }),
        HALF: t('info.will-pay-per-half-year', { price: selectedPlan?.price }),
        YEAR: t('info.will-pay-per-year', { price: selectedPlan?.price }),
        ONE_TIME: t('info.one-time-connector', { value: selectedPlan?.price }),
      };

      if (periodPayments[period]) {
        return periodPayments[period];
      }
    }

    return '';
  };

  const getPriceWithDiscount = (price, couponData) => {
    const discount = couponData?.discount_value;
    const discountType = couponData?.discount_type;
    if (discount) {
      if (discountType === 'PERCENT_OFF' || discountType === 'HAGGLING') {
        const roundedPrice = Math.round(((price - (price * discount)) + Number.EPSILON) * 100) / 100;
        return {
          originalPrice: price,
          price: roundedPrice,
          discount: `${discount * 100}%`,
          discountType,
        };
      }
      if (discountType === 'FIXED_PRICE') {
        return {
          originalPrice: price,
          price: price - discount,
          discount: `$${Math.round(discount)}`,
          discountType,
        };
      }
    }
    return {
      price,
      discount: '0%',
    };
  };

  const getSelfAppliedCoupon = async (plan) => {
    try {
      if (plan) {
        const { data } = await bc.payment({ plan, country_code }).verifyCoupon();
        const coupon = data[0];
        if (data.length > 0) {
          setSelfAppliedCoupon({
            ...coupon,
            plan,
          });
        }
      }
    } catch (e) {
      console.log(e);
    }
  };

  const applyDiscountCouponsToPlans = (pricingList, coupon) => {
    if (!coupon) return pricingList;
    return pricingList.map((item) => {
      const { price } = item;
      if (price < 1) return item;
      const discountOperation = getPriceWithDiscount(price, coupon);
      return {
        ...item,
        price: discountOperation.price,
        priceText: item.priceText.replace(item.price, discountOperation.price),
        lastPrice: item.priceText,
      };
    });
  };

  const handleSubscribeToPlan = async ({ slug, onSubscribedToPlan = () => { }, disableRedirects = false }) => {
    try {
      const data = await generatePlan(slug);

      onSubscribedToPlan(data);

      const respData = await getChecking(data);

      const respPayment = await handlePayment({
        ...respData,
        installments: respData?.how_many_months,
      }, null, disableRedirects);

      return respPayment;
    } catch (error) {
      console.error('Error handling subscribe to plan', error);
      createToast({
        position: 'top',
        title: t('alert-message:payment-error'),
        status: 'error',
        duration: 7000,
        isClosable: true,
      });
      return error;
    }
  };

  const subscribeFreePlan = async (checking, planOverride = null) => {
    const planForCheckout = planOverride || selectedPlan;
    if (!isPaymentIdle || isSubmittingPayment || !planForCheckout?.plan_id) return;
    setIsSubmittingPayment(true);

    try {
      const respPayment = await handlePayment({
        ...checking,
        installments: planForCheckout?.how_many_months,
      }, null, true, planForCheckout);

      if (respPayment?.status_code >= 400) {
        setPaymentStatus('error');
        setDeclinedPayment({
          title: t('transaction-denied'),
          description: respPayment?.detail || t('payment-not-processed'),
        });
      }

      const silentCode = respPayment?.silent_code;
      if (silentCode) {
        if (silentCode === SILENT_CODE.CARD_ERROR) {
          setPaymentStatus('error');
          setDeclinedPayment({
            title: t('transaction-denied'),
            description: t('card-declined'),
          });
        }
        if (SILENT_CODE.LIST_PROCESSING_ERRORS.includes(silentCode)) {
          setPaymentStatus('error');
          setDeclinedPayment({
            title: t('transaction-denied'),
            description: t('payment-not-processed'),
          });
        }
        if (silentCode === SILENT_CODE.UNEXPECTED_EXCEPTION) {
          setPaymentStatus('error');
          setDeclinedPayment({
            title: t('transaction-denied'),
            description: t('payment-error'),
          });
        }
      }

      if (respPayment?.status === 'FULFILLED') {
        setPaymentStatus('success');
      }

      setLoader('plan', false);
    } catch (error) {
      setLoader('plan', false);
      setPaymentStatus('error');
      setDeclinedPayment({
        title: t('transaction-denied'),
        description: t('payment-not-processed'),
      });
      createToast({
        position: 'top',
        title: t('alert-message:payment-error'),
        status: 'error',
        duration: 7000,
        isClosable: true,
      });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const reactivatePlan = (planSlug, planStatus) => {
    if (planStatus === 'CANCELLED') {
      setPaymentStatus('idle');
      router.push(`/checkout?plan=${planSlug}`);
    }
  };

  return {
    state,
    stepsEnum,
    isFirstStep,
    isSecondStep,
    isThirdStep,
    handlePayment,
    handleCoinbasePayment,
    getChecking,
    getPaymentText,
    handleServiceToConsume,
    getPaymentMethods,
    getSavedCard,
    getPriceWithDiscount,
    getSelfAppliedCoupon,
    applyDiscountCouponsToPlans,
    subscriptionStatusDictionary,
    handleSubscribeToPlan,
    processPlans,
    handleSuggestedPlan,
    validatePlanExistence,
    subscribeFreePlan,
    reactivatePlan,
    generatePlan,
  };
};

export default useSignup;
