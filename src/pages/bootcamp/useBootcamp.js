import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import useTranslation from 'next-translate/useTranslation';
import useAuth from '../../hooks/useAuth';
import useSignup from '../../hooks/useSignup';
import useStyle from '../../hooks/useStyle';
import useRigo from '../../hooks/useRigo';
import useCohortHandler from '../../hooks/useCohortHandler';
import useCustomToast from '../../hooks/useCustomToast';
import { usePersistentBySession } from '../../hooks/usePersistent';
import { usePlanPrice, handlePriceTextWithCoupon } from '../../utils/getPriceWithDiscount';
import useSession from '../../hooks/useSession';
import bc from '../../services/breathecode';
import { getCohort } from '../../lib/admissions';
import { processRelatedAssignments } from '../../utils/cohorts';
import { adjustNumberBeetwenMinMax, cleanObject, setStorageItem, isWindow, getBrowserInfo, getQueryString } from '../../utils';
import { parseQuerys } from '../../utils/url';
import { BREATHECODE_HOST, ORIGIN_HOST, BASE_COURSE } from '../../utils/variables';
import { SUBS_STATUS, generatePlan, getAllMySubscriptions, getTranslations } from '../../handlers/subscriptions';
import { filterOffersByCourseCohort, getLowestPayableOption, getPlanOffers } from '../../lib/planOffers';
import { error } from '../../utils/logging';
import { reportDatalayer } from '../../utils/requests';
import axiosInstance from '../../axios';
import completions from './completion-jobs.json';

export const useBootcamp = () => {
  const { t, lang } = useTranslation('course');
  const { state, getPriceWithDiscount, getSelfAppliedCoupon, applyDiscountCouponsToPlans } = useSignup();
  const [coupon] = usePersistentBySession('coupon', '');
  const [data, setData] = useState({});
  const { selfAppliedCoupon } = state;
  const showBottomCTA = useRef(null);
  const [isCtaVisible, setIsCtaVisible] = useState(false);
  const [showVideoInCta, setShowVideoInCta] = useState(true);
  const [allDiscounts, setAllDiscounts] = useState([]);
  const { isAuthenticated, user, logout, reSetUserAndCohorts, isLoading: isAuthLoading } = useAuth();
  const { hexColor, backgroundColor, fontColor, borderColor, complementaryBlue, featuredColor, backgroundColor7, backgroundColor8 } = useStyle();
  const { isRigoInitialized, rigo } = useRigo();
  const { setCohortSession } = useCohortHandler();
  const { createToast } = useCustomToast({ toastId: 'choose-program-pricing-detail' });
  const [isFetching, setIsFetching] = useState(false);
  const [readyToRefetch, setReadyToRefetch] = useState(false);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [financeSelected, setFinanceSelected] = useState({
    selectedFinanceIndex: 0,
    selectedIndex: 0,
  });
  const [relatedSubscription, setRelatedSubscription] = useState(null);
  const [cohortData, setCohortData] = useState({});
  const [planData, setPlanData] = useState({});
  const [initialDataIsFetching, setInitialDataIsFetching] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [liveClasses, setLiveClasses] = useState([]);
  const [isLoadingLiveClasses, setIsLoadingLiveClasses] = useState(false);
  const { location, isLoadingLocation } = useSession();
  const router = useRouter();
  const translationsObj = getTranslations(t);
  const limitViewStudents = 3;
  const planPriceFormatter = usePlanPrice();

  const cohortId = data?.cohort?.id;
  const isVisibilityPublic = data.visibility === 'PUBLIC';
  const courseColor = data?.color;
  const { course_slug: courseSlug } = router.query;

  const students = cohortData.students || [];
  const instructors = cohortData.instructors || [];
  const cancelledButValid = relatedSubscription?.status === 'CANCELLED' && relatedSubscription && (
    (relatedSubscription.valid_until && new Date(relatedSubscription.valid_until) > new Date())
    || (relatedSubscription.next_payment_at && new Date(relatedSubscription.next_payment_at) > new Date())
  );
  const existsRelatedSubscription = relatedSubscription?.status === SUBS_STATUS.ACTIVE || relatedSubscription?.status === SUBS_STATUS.FULLY_PAID || cancelledButValid;

  const planList = planData?.planList || [];
  const payableList = planList.filter((plan) => plan?.type === 'PAYMENT');
  const freePlan = planList?.find((plan) => plan?.type === 'TRIAL' || plan?.type === 'FREE');
  const featuredPlanToEnroll = freePlan?.plan_slug ? freePlan : payableList?.[0];
  const pathname = router.asPath.split('#')[0];

  const reviewsData = t('course:reviews', {}, { returnObjects: true });
  const reviewsForCurrentCourse = reviewsData[data?.slug] || reviewsData[data?.plan_slug];

  // Get suggested plan addons slugs from course (it's an array of strings, not objects)
  const suggestedPlanAddonsSlugs = Array.isArray(data?.suggested_plan_addon) && data.suggested_plan_addon.length > 0
    ? data.suggested_plan_addon.filter((slug) => slug && typeof slug === 'string' && slug.length > 0).join(',')
    : null;

  const enrollQuerys = payableList?.length > 0 ? parseQuerys({
    plan: featuredPlanToEnroll?.plan_slug,
    has_available_cohorts: planData?.has_available_cohorts,
    cohort: cohortId,
    course_slug: data?.slug,
    course_title: data?.course_translation?.title,
    coupon: getQueryString('coupon'),
    course: data?.slug,
    ...(suggestedPlanAddonsSlugs && { plan_addons: suggestedPlanAddonsSlugs }),
  }) : `?plan=${data?.plan_slug}&cohort=${cohortId}&course=${data?.slug}${suggestedPlanAddonsSlugs ? `&plan_addons=${suggestedPlanAddonsSlugs}` : ''}`;

  const isMultipleSuggested = planData?.purchaseMode === 'pricing';
  const featurePrice = isMultipleSuggested
    ? planData?.lowestOfferLabel
    : planPriceFormatter(featuredPlanToEnroll, planList, allDiscounts);
  const featurePriceOriginal = isMultipleSuggested
    ? planData?.lowestOfferOriginalLabel
    : planPriceFormatter(featuredPlanToEnroll, planList, []);
  const hasFeaturePriceDiscount = (
    allDiscounts.length > 0
    && !featuredPlanToEnroll?.isFreeTier
    && featurePriceOriginal !== featurePrice
  );
  const purchaseHref = isMultipleSuggested
    ? planData?.pricingHref
    : `/checkout${enrollQuerys}`;

  const getAlternativeTranslation = (slug, params = {}, options = {}) => {
    const keys = slug.split('.');
    const result = keys.reduce((acc, key) => {
      if (acc && acc[key] !== undefined) return acc[key];
      return null;
    }, data?.course_translation?.landing_variables);

    if (result !== null) return result;
    if (options.noFallback) return null;

    const translation = t(slug, params, options);
    return translation !== slug ? translation : null;
  };

  const faqList = getAlternativeTranslation('faq', {}, { returnObjects: true }) || [];
  const features = getAlternativeTranslation('features', {}, { returnObjects: true }) || {};
  const featuredBullets = getAlternativeTranslation('featured-bullets', {}, { returnObjects: true }) || [];
  const partnerIcon = getAlternativeTranslation('partner-icon', {}, { noFallback: true });
  const partnerLogo = getAlternativeTranslation('partner-logo', {}, { noFallback: true });
  const partnerDisplay = partnerIcon || partnerLogo || null;
  const countryCode = location?.countryShort;

  const studentsImages = t(`students-course-images.${data?.slug}`, {}, { returnObjects: true });
  const supportProfileImages = t('support-profile-images', {}, { returnObjects: true });

  const getElementTopOffset = (elem) => {
    if (elem && isWindow) {
      const rect = elem.getBoundingClientRect();
      const { scrollY } = window;
      return rect.top + scrollY;
    }
    return 0;
  };

  const redirectTocohort = (userCohorts) => {
    const cohort = cohortData?.cohortSyllabus?.cohort;
    axiosInstance.defaults.headers.common.Academy = cohort.academy.id;

    const joinedCohort = userCohorts.find(({ slug }) => slug === cohort?.slug);
    setCohortSession({
      ...joinedCohort,
    });
    router.push(joinedCohort.selectedProgramSlug);
  };

  const redirectToCohortIfItsReady = async ({ withAlert = true, callback = () => { } } = {}) => {
    const { cohorts: userCohorts } = await reSetUserAndCohorts();
    const alreadyHaveThisCohort = userCohorts?.some((cohort) => cohort?.id === cohortId);

    if (alreadyHaveThisCohort && existsRelatedSubscription) {
      callback();
      if (withAlert) {
        createToast({
          position: 'top',
          title: t('dashboard:already-have-this-cohort'),
          status: 'success',
          duration: 5000,
        });
      }
      redirectTocohort(userCohorts);
    }
  };

  const joinCohort = () => {
    if (isAuthenticated && existsRelatedSubscription) {
      reportDatalayer({
        dataLayer: {
          event: 'join_cohort',
          cohort_id: cohortId,
          agent: getBrowserInfo(),
        },
      });
      setIsFetching(true);
      bc.admissions().joinCohort(cohortId)
        .then(async (resp) => {
          const dataRequested = await resp.data;
          if (dataRequested?.status === 'ACTIVE' || cancelledButValid) {
            setReadyToRefetch(true);
          }
          if (dataRequested?.status_code === 400) {
            createToast({
              position: 'top',
              title: dataRequested?.detail,
              status: 'info',
              duration: 5000,
              isClosable: true,
            });
            setTimeout(() => {
              router.push('/choose-program');
            }, 600);
          }
          if (dataRequested?.status_code > 400) {
            createToast({
              position: 'top',
              title: dataRequested?.detail,
              status: 'error',
              duration: 5000,
              isClosable: true,
            });
            router.push('#pricing');
          }
        })
        .catch((err) => {
          console.log(err);
          setTimeout(() => {
            setIsFetching(false);
          }, 600);
        });
    } else {
      router.push('#pricing');
    }
  };

  const assetCount = cohortData?.modulesInfo?.count;
  const assignmentList = cohortData?.modulesInfo?.assignmentList;
  const benefitsBullets = t('course-default-bullets', {}, { returnObjects: true });

  const getInitialData = async () => {
    setInitialDataIsFetching(true);

    try {
      const { data: courseData } = await bc.marketing({ lang, country_code: countryCode }).getCourse(courseSlug);

      if (courseData?.status_code === 404) {
        throw new Error('Course not found');
      }

      setData(courseData);

      const cohortSyllabus = await (async () => {
        try {
          const cohort = await getCohort(courseData?.cohort?.id);
          const syllabusSlug = cohort?.syllabus_version?.slug;
          const syllabusVersion = cohort?.syllabus_version?.version;

          const { data: syllabusData } = await bc.admissions({
            slug: syllabusSlug,
            version: syllabusVersion,
          }).getPublicSyllabusVersion();

          const syllabusItem = Array.isArray(syllabusData) ? syllabusData[0] : syllabusData;
          const cohortSyllabusList = syllabusItem?.json?.days || syllabusItem?.json?.modules || [];

          const newModulesStruct = cohortSyllabusList.map((module) => {
            const relatedAssignments = processRelatedAssignments(module);
            const { content, filteredContent, filteredContentByPending } = relatedAssignments;
            return {
              id: module?.id,
              title: module?.label || '',
              description: module?.description || '',
              content,
              exists_activities: content?.length > 0,
              filteredContent,
              filteredContentByPending: content?.length > 0 ? filteredContentByPending : null,
              duration_in_days: module?.duration_in_days || null,
              teacherInstructions: module?.teacher_instructions || '',
              extendedInstructions: module.extended_instructions || '>:warning: No available instruction found for this module',
              keyConcepts: module['key-concepts'],
            };
          });

          return {
            syllabus: {
              ...syllabusItem,
              modules: newModulesStruct,
            },
            cohort: cohort || {},
          };
        } catch (err) {
          error('Error fetching cohort syllabus:', err);
          return {};
        }
      })();

      const getModulesInfo = async () => {
        try {
          const assetTypeCount = { lesson: 0, project: 0, quiz: 0, exercise: 0 };
          const projects = [];
          const exercises = [];
          const featuredAssetSlugs = courseData?.course_translation?.featured_assets?.split(',') || [];
          const language = lang === 'en' ? 'us' : lang;

          cohortSyllabus?.syllabus?.modules?.forEach((module) => {
            module?.content.forEach((task) => {
              if (task?.task_type) {
                const taskType = task.task_type.toLowerCase();
                assetTypeCount[taskType] += 1;
                if (taskType === 'project') projects.push(task);
                if (taskType === 'exercise') exercises.push(task);
              }
            });
          });

          console.log('exercises', projects);

          const filterAssets = (assets, isFeatured) => assets.filter((asset) => {
            const hasTranslation = asset?.translations && asset?.translations[language];
            if (!hasTranslation) return false;

            const assetSlug = asset?.translations[language]?.slug;
            return isFeatured ? featuredAssetSlugs.includes(assetSlug) : !featuredAssetSlugs.includes(assetSlug);
          });

          // Featured assets found inside the syllabus
          const featuredFromSyllabus = [
            ...filterAssets(exercises, true),
            ...filterAssets(projects, true),
          ];

          // Identify featured slugs NOT found in the syllabus
          const foundSlugs = featuredFromSyllabus.map((asset) => asset?.translations?.[language]?.slug);
          const externalSlugs = featuredAssetSlugs
            .map((s) => s.trim())
            .filter((slug) => slug && !foundSlugs.includes(slug));

          // Fetch external assets from the registry API
          const externalAssets = await Promise.all(
            externalSlugs.map((slug) => bc.get(`${BREATHECODE_HOST}/v1/registry/asset/${slug}`)
              .then((resp) => resp.json())
              .then((assetData) => (assetData?.slug ? assetData : null))
              .catch(() => null)),
          );

          let combinedFeaturedAssets = [...featuredFromSyllabus];

          if (combinedFeaturedAssets.length < 3) {
            const remainingNeeded = 3 - combinedFeaturedAssets.length;
            const additionalItems = [
              ...filterAssets(exercises, false),
              ...filterAssets(projects, false),
            ].slice(-remainingNeeded);

            combinedFeaturedAssets = [...combinedFeaturedAssets, ...additionalItems];
          }

          // Fetch full data for syllabus-based featured assets
          const syllabusAssignmentsFetch = await Promise.all(
            combinedFeaturedAssets.map((item) => bc.get(`${BREATHECODE_HOST}/v1/registry/asset/${item?.translations?.[language]?.slug}`)
              .then((assignmentResp) => assignmentResp.json())
              .catch(() => null)),
          );

          const validExternalAssets = externalAssets.filter(Boolean);
          const validSyllabusAssets = syllabusAssignmentsFetch.filter(Boolean);
          const allAssignments = [...validExternalAssets, ...validSyllabusAssets];

          return {
            count: assetTypeCount,
            assignmentList: allAssignments,
          };
        } catch (errorMsg) {
          error('Error fetching module info:', errorMsg);
          return { count: {}, assignmentList: [] };
        }
      };

      const coursePlanData = await generatePlan(courseData?.plan_slug, translationsObj, countryCode);
      const userPlanSlugs = isAuthenticated
        ? [...new Set(
          ((await getAllMySubscriptions()) || [])
            .filter((subscription) => {
              const status = subscription?.status;
              const subscriptionCancelledButValid = status === 'CANCELLED' && (
                (subscription?.valid_until && new Date(subscription.valid_until) > new Date())
                || (subscription?.next_payment_at && new Date(subscription.next_payment_at) > new Date())
              );
              return status === SUBS_STATUS.ACTIVE
                || status === SUBS_STATUS.FREE_TRIAL
                || status === SUBS_STATUS.FULLY_PAID
                || status === SUBS_STATUS.PAYMENT_ISSUE
                || subscriptionCancelledButValid;
            })
            .map((subscription) => subscription?.plans?.[0]?.slug)
            .filter(Boolean),
        )]
        : [];
      let matchingOffers = [];
      if (userPlanSlugs.length > 0) {
        const offerLists = await Promise.all(userPlanSlugs.map((originalPlan) => getPlanOffers({
          originalPlan,
          countryCode,
        })));
        const seenSuggestedSlugs = new Set();
        const offers = offerLists.flat().filter((offer) => {
          const suggestedSlug = offer?.suggested_plan?.slug;
          if (!suggestedSlug || seenSuggestedSlugs.has(suggestedSlug)) return false;
          seenSuggestedSlugs.add(suggestedSlug);
          return true;
        });
        matchingOffers = filterOffersByCourseCohort(offers, courseData?.cohort?.slug);
      }

      let formatedPlanData = {
        ...coursePlanData,
        planList: coursePlanData?.plans || [],
        purchaseMode: 'checkout',
      };
      let couponPlanSlug = courseData?.plan_slug;

      if (matchingOffers.length === 1) {
        const suggestedPlanData = await generatePlan(matchingOffers[0]?.suggested_plan?.slug, translationsObj, countryCode);
        formatedPlanData = {
          ...suggestedPlanData,
          planList: suggestedPlanData?.plans || [],
          purchaseMode: 'checkout',
        };
        couponPlanSlug = matchingOffers[0]?.suggested_plan?.slug;
      }

      if (matchingOffers.length > 1) {
        const suggestedPlansData = await Promise.all(matchingOffers.map((offer) => (
          generatePlan(offer?.suggested_plan?.slug, translationsObj, countryCode)
        )));
        const lowestOption = getLowestPayableOption([coursePlanData, ...suggestedPlansData]);
        const pricingPlanSlug = matchingOffers[0]?.original_plan?.slug || courseData?.plan_slug;
        const pricingHref = `/pricing?plan=${pricingPlanSlug}&course=${courseData?.slug}`;
        formatedPlanData = {
          ...coursePlanData,
          planList: coursePlanData?.plans || [],
          purchaseMode: 'pricing',
          pricingHref,
          fromOption: lowestOption,
        };
        couponPlanSlug = lowestOption?.plan_slug || courseData?.plan_slug;
      }

      const modulesInfo = await getModulesInfo();

      const studentList = await bc.admissions({ roles: 'STUDENT', cohort_id: courseData?.cohort?.id }).getPublicMembers()
        .then((respMembers) => respMembers.data)
        .catch((err) => {
          error('Error fetching cohort users:', err);
          return [];
        });

      const uniqueStudents = studentList?.length > 0 ? studentList?.filter((student, index, self) => self.findIndex((l) => (
        l.user.id === student.user.id
      )) === index) : [];

      const instructorsList = await bc.admissions({
        roles: 'TEACHER,ASSISTANT',
        cohort_id: courseData?.cohort?.id,
      }).getPublicMembers()
        .then((respMembers) => respMembers.data);
      const uniqueInstructors = instructorsList?.length > 0 ? instructorsList?.filter((instructor, index, self) => self.findIndex((l) => (
        l.user.id === instructor.user.id
      )) === index) : [];

      await getSelfAppliedCoupon(couponPlanSlug);
      const couponOnQuery = await getQueryString('coupon');
      const { data: allCouponsApplied } = await bc.payment({ coupons: [couponOnQuery || coupon], plan: couponPlanSlug, country_code: countryCode }).verifyCoupon();
      setAllDiscounts(allCouponsApplied);

      if (formatedPlanData?.purchaseMode === 'pricing' && formatedPlanData?.fromOption) {
        const { fromOption } = formatedPlanData;
        const formatFromLabel = (discounts) => {
          const priceLabel = handlePriceTextWithCoupon(fromOption?.priceText, discounts);
          if (fromOption?.period === 'YEAR') {
            return t('signup:info.enroll-from-yearly', { price: priceLabel }, { default: `Enroll from ${priceLabel}/yr` });
          }
          if (fromOption?.period === 'MONTH' || fromOption?.period === 'FINANCING') {
            return t('signup:info.enroll-from-monthly', { price: priceLabel }, { default: `Enroll from ${priceLabel}/mo` });
          }
          return t('signup:info.enroll-from-price', { price: priceLabel }, { default: `Enroll from ${priceLabel}` });
        };
        formatedPlanData = {
          ...formatedPlanData,
          lowestOfferLabel: formatFromLabel(allCouponsApplied),
          lowestOfferOriginalLabel: formatFromLabel([]),
        };
      }

      setCohortData({
        cohortSyllabus,
        students: uniqueStudents,
        instructors: uniqueInstructors,
        modulesInfo,
      });
      setPlanData(formatedPlanData);

      // Get live classes for syllabuses
      if (Array.isArray(courseData?.syllabus) && courseData.syllabus.length > 0) {
        setIsLoadingLiveClasses(true);
        const syllabusIds = courseData.syllabus
          .map((syllabus) => syllabus?.id)
          .filter((id) => id != null);

        if (syllabusIds.length > 0) {
          try {
            // Pass syllabus IDs as comma-separated string
            const { data: liveClassesData } = await bc.events({
              syllabus: syllabusIds.join(','),
              upcoming: true,
            }).publicLiveClass();

            const sortedLiveClasses = Array.isArray(liveClassesData)
              ? [...liveClassesData].sort((a, b) => {
                const now = new Date();
                const aStart = a?.starting_at ? new Date(a.starting_at) : null;
                const aEnd = a?.ending_at || a?.ended_at ? new Date(a.ending_at || a.ended_at) : null;
                const bStart = b?.starting_at ? new Date(b.starting_at) : null;
                const bEnd = b?.ending_at || b?.ended_at ? new Date(b.ending_at || b.ended_at) : null;
                const aIsLive = aStart && aEnd && aStart <= now && aEnd > now;
                const bIsLive = bStart && bEnd && bStart <= now && bEnd > now;
                if (aIsLive && !bIsLive) return -1;
                if (!aIsLive && bIsLive) return 1;
                return (aStart || 0) - (bStart || 0);
              })
              : [];
            setLiveClasses(sortedLiveClasses);
          } catch (err) {
            error('Error fetching live classes:', err);
            setLiveClasses([]);
          } finally {
            setIsLoadingLiveClasses(false);
          }
        } else {
          setIsLoadingLiveClasses(false);
        }
      }

      setInitialDataIsFetching(false);
    } catch (errorMsg) {
      error('Error fetching course data:', errorMsg);
      setInitialDataIsFetching(false);
      createToast({
        position: 'top',
        title: t('course-not-found'),
        description: t('course-not-found-description'),
        status: 'error',
        duration: 5000,
        isClosable: true,
      });
      router.push('/');
    }
  };

  const goToFinancingOptions = () => {
    router.push('#pricing');
    setFinanceSelected({
      selectedFinanceIndex: 1,
      selectedIndex: 0,
    });
  };

  const adjustFontSizeForMobile = (html) => {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      return html?.replace(/font-size:\s*\d+px;?/gi, 'font-size: 36px;');
    }
    return html;
  };

  const imageSource = Array.isArray(studentsImages) && studentsImages.length > 0
    ? studentsImages.slice(0, limitViewStudents)
    : students.slice(0, limitViewStudents).map((student) => {
      const existsAvatar = student.user.profile?.avatar_url;
      const avatarNumber = adjustNumberBeetwenMinMax({
        number: student.user?.id,
        min: 1,
        max: 20,
      });
      return existsAvatar || `${BREATHECODE_HOST}/static/img/avatar-${avatarNumber}.png`;
    });

  const assetCountByType = {
    lesson: assetCount?.lesson || 0,
    exercise: assetCount?.exercise || 0,
    project: assetCount?.project || 0,
  };

  const courseContentList = data?.course_translation?.course_modules?.length > 0
    ? data?.course_translation?.course_modules.map((module) => ({
      certificate: module.certificate,
      time: module.time,
      exercises: module.exercises,
      projects: module.projects,
      readings: module.readings,
      title: module.name,
      description: module.description,
    })) : [];

  const tryRigobot = (targetId) => {
    rigo.updateOptions({
      showBubble: true,
      target: targetId,
      highlight: true,
      welcomeMessage: getAlternativeTranslation('rigobot.message', { title: data?.course_translation?.title }),
      collapsed: false,
      purposeSlug: '4geekscom-public-agent',
    });
  };

  useEffect(() => {
    if (isRigoInitialized && data?.course_translation && !initialDataIsFetching && planData?.slug) {
      const plans = applyDiscountCouponsToPlans(planData.planList, selfAppliedCoupon);
      const { discount } = getPriceWithDiscount(0, selfAppliedCoupon);

      const plansContext = plans.map((plan) => `
        - ${plan.title}
        price: ${plan.priceText}
        period: ${plan.period_label}
        ${plan.lastPrice ? `original price: ${plan.lastPrice}\n discount: ${discount}\n` : ''}
      `);
      const syllabusContext = cohortData?.cohortSyllabus?.syllabus?.json
        ? cohortData.cohortSyllabus.syllabus.json.days
          .map(({ label, description }) => `- Title: ${typeof label === 'object' ? (label[lang] || label.us) : label}, Description: ${typeof description === 'object' ? (description[lang] || description.us) : description}`)
        : '';

      let context = `
        description: ${data.course_translation?.description}
        ${syllabusContext ? `Modules: ${syllabusContext}` : ''}
        plans: ${plansContext}
        payment-methods: ${getAlternativeTranslation('rigobot.payment-methods')},
      `;

      if (selfAppliedCoupon) {
        context += `\n coupon: ${discount} off`;
      }

      rigo.updateOptions({
        showBubble: false,
        completions,
        context,
      });
    }
  }, [isRigoInitialized, lang, initialDataIsFetching, planData]);

  useEffect(() => {
    const checkCtaVisibility = () => {
      if (showBottomCTA.current) {
        const top = getElementTopOffset(showBottomCTA.current);
        setIsCtaVisible(top - window.scrollY > 700);
        setShowVideoInCta(window.scrollY === 0);
      } else {
        setIsCtaVisible(true);
        setShowVideoInCta(window.scrollY === 0);
      }
    };

    checkCtaVisibility();

    const handleScroll = () => {
      checkCtaVisibility();
    };

    window.addEventListener('scroll', handleScroll);
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    if (!isLoadingLocation && !isAuthLoading) getInitialData();
  }, [lang, pathname, isLoadingLocation, isAuthLoading, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      getAllMySubscriptions().then((subscriptions) => {
        const subscriptionRelatedToThisCohort = subscriptions?.length > 0 ? subscriptions?.find((sbs) => {
          const isRelated = sbs?.selected_cohort_set?.cohorts.some((elmnt) => elmnt?.id === cohortId);
          return isRelated;
        }) : null;

        setRelatedSubscription(subscriptionRelatedToThisCohort);
      });
    }
  }, [isAuthenticated, cohortId]);

  useEffect(() => {
    if (isAuthenticated && cohortData?.cohortSyllabus?.cohort?.id) redirectToCohortIfItsReady();
  }, [isAuthenticated, cohortData]);

  useEffect(() => {
    let interval;
    if (readyToRefetch && timeElapsed < 10) {
      interval = setInterval(() => {
        setTimeElapsed((prevTime) => prevTime + 1);
        redirectToCohortIfItsReady({
          withAlert: false,
          callback: () => clearInterval(interval),
        });
      }, 1500);
    }
    if (readyToRefetch === false) {
      setTimeElapsed(0);
      clearInterval(interval);
    }
  }, [readyToRefetch]);

  useEffect(() => {
    if (assignmentList && assignmentList.length > 0) {
      assignmentList.forEach((assignment) => {
        if (assignment?.preview) {
          const img = new window.Image();
          img.src = assignment.preview;
        }
      });
    }
  }, [assignmentList]);

  const structuredData = data?.course_translation ? {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: data.course_translation.title,
    description: data.course_translation.description,
    url: `${ORIGIN_HOST}${lang === 'en' ? '' : lang}/bootcamp/${router.query.courseSlug}`,
    image: `${ORIGIN_HOST}/static/images/4geeks.png`,
    provider: {
      '@type': 'Organization',
      name: '4Geeks Academy',
      sameAs: 'https://www.4geeksacademy.com/',
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${ORIGIN_HOST}${lang === 'en' ? '' : lang}/bootcamp/${router.query.courseSlug}`,
    },
  } : {};

  const cleanedStructuredData = cleanObject(structuredData);

  return {
    // State
    data,
    cohortData,
    planData,
    showModal,
    isCtaVisible,
    isFetching,
    initialDataIsFetching,
    financeSelected,
    allDiscounts,
    imageSource,
    assignmentList,
    assetCountByType,
    courseContentList,
    faqList,
    features,
    featuredBullets,
    reviewsForCurrentCourse,
    cleanedStructuredData,
    showBottomCTA,
    studentsImages,
    supportProfileImages,
    showVideoInCta,

    // Computed values
    isAuthenticated,
    existsRelatedSubscription,
    isVisibilityPublic,
    courseColor,
    featurePrice,
    featurePriceOriginal,
    hasFeaturePriceDiscount,
    featuredPlanToEnroll,
    enrollQuerys,
    purchaseHref,
    benefitsBullets,
    students,
    instructors,
    cohortId,
    selfAppliedCoupon,
    user,
    hexColor,
    backgroundColor,
    fontColor,
    borderColor,
    complementaryBlue,
    featuredColor,
    backgroundColor7,
    backgroundColor8,
    assetCount,
    BASE_COURSE,
    partnerDisplay,
    partnerIcon,
    partnerLogo,
    suggestedPlanAddonsSlugs,
    liveClasses,
    isLoadingLiveClasses,

    // Functions
    setShowModal,
    joinCohort,
    goToFinancingOptions,
    getAlternativeTranslation,
    adjustFontSizeForMobile,
    tryRigobot,
    logout,
    router,
    t,
    lang,
    setStorageItem,
  };
};

export default useBootcamp;
