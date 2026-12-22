import useTranslation from 'next-translate/useTranslation';
import normalizeCheckoutBullets from '../utils/normalizeCheckoutBullets';

const getPlanOwnedFeaturedInfo = (plan) => {
  if (Array.isArray(plan?.features) && plan.features.length > 0) {
    return normalizeCheckoutBullets(plan.features);
  }
  return null;
};

const usePlanMktInfo = () => {
  const { t } = useTranslation('signup');

  const getPlanFeatures = async (plans) => {
    if (!plans?.length) return [];

    return plans.map((plan) => {
      const planOwnedFeaturedInfo = getPlanOwnedFeaturedInfo(plan);

      try {
        const customFeatures = t(`plans/${plan?.plan_slug}:info`, {}, { returnObjects: true });
        const defaultFreeMktInfo = t('pricing.basic-plan', {}, { returnObjects: true });
        const defaultPaymentMktInfo = t('pricing.premium-plan', {}, { returnObjects: true });

        const isValidCustomFeatures = typeof customFeatures !== 'string';
        const defaultUsedMktInfo = plan?.price > 0 ? defaultPaymentMktInfo : defaultFreeMktInfo;
        const showedMktInfo = isValidCustomFeatures ? customFeatures : defaultUsedMktInfo;

        return {
          ...plan,
          ...showedMktInfo,
          plan_title: plan?.plan_title || plan?.title,
          ...(planOwnedFeaturedInfo ? { featured_info: planOwnedFeaturedInfo } : {}),
        };
      } catch (error) {
        console.error(`Failed to load plan info for ${plan?.plan_slug}:`, error);
        const defaultUsedMktInfo = plan?.price > 0
          ? t('pricing.premium-plan', {}, { returnObjects: true })
          : t('pricing.basic-plan', {}, { returnObjects: true });

        return {
          ...plan,
          ...defaultUsedMktInfo,
          plan_title: plan?.plan_title || plan?.title,
          ...(planOwnedFeaturedInfo ? { featured_info: planOwnedFeaturedInfo } : {}),
        };
      }
    });
  };

  return { getPlanFeatures };
};

export default usePlanMktInfo;
