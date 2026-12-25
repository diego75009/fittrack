# La méthode FitTrack (règles appliquées par l'app)

## Les paliers
- Un palier = 200 kcal (exemple : 50 g de glucides). Les calories ne changent que par paliers.
- La décision vient de la tendance du poids : moyenne des pesées des 7 derniers jours contre celle des 7 jours d'avant (au moins 3 pesées de chaque côté). « Stagne » = baisse de moins de 0,25 % du poids par semaine.
- Une proposition n'est jamais appliquée sans l'accord de l'utilisateur : c'est lui qui valide dans l'app.
- Après un changement de palier, attendre 7 jours sur ce palier avant de juger (28 en prise de masse).
- Si les calories de la semaine s'écartent en moyenne de plus de 150 kcal de l'objectif, on ne change pas de palier : le poids ne dit rien de fiable.

## Règles par phase (poids qui baisse / stagne / monte)
- Recherche de maintenance : rien / +200 / la maintenance est le palier d'avant.
- Descente : rien / −200 / −200 (rythme visé 0,5 à 1 % du poids par semaine ; au-delà de 1 %, on ne descend pas).
- Remontée : rien / +200 / rien, sauf à 200 kcal de la maintenance : la maintenance est le palier d'avant et la descente reprend.
- Régime inversé : +200 / +200 / rien, sauf près de la maintenance : +200 pour vérifier, puis « c'est ma maintenance ».
- Prise de masse : +200 / rien / rien, point tous les 28 jours, sur 4 à 8 mois.
- Maintenance : +200 / rien / −200.
- Diet Break : tout en pause (pas d'objectif ni de proposition), sans fin fixée ou à des dates prévues. Pesées ignorées : hors de la tendance jusqu'à reprise.

## Le jour et les calories
- Ligne d'un jour J = poids du matin de J + pas de la veille (tapés le matin de J) + calories mangées le jour J.
- Sans repas noté, l'app compte que l'objectif est respecté.
- Objectif du jour = le palier, fixe : pas de bonus de pas (les pas en plus creusent le déficit). Un écart ne se rattrape pas les jours suivants.
- Série (flamme) : un jour compte si l'objectif de pas est atteint.

# Mes sources (texte de l'app)

## La dépense estimée (le calcul)

Ta dépense d’une journée est la somme de cinq parts, à partir de ton poids, ta taille, ton sexe, ton % de masse grasse, tes pas et tes séances.

**Métabolisme de repos** : Katch-McArdle, sur la masse maigre : 370 + 21,6 × masse maigre (kg).

**Digestion** : 10 % de la dépense totale (effet thermique d’une alimentation mixte).

**Vie quotidienne hors marche** : 20 % du métabolisme de repos.

**Marche** : 0,5 kcal par kg et par km ; longueur de pas 0,415 × taille (homme), 0,413 × taille (femme).

**Musculation** : une séance d’une heure à 5 METs, soit (5 − 1) × poids (kg) kcal par séance, ramenée par jour.

Sources :
- Cunningham JJ. A reanalysis of the factors influencing basal metabolic rate in normal adults. Am J Clin Nutr, 1980. (doi:10.1093/ajcn/33.11.2372)
- Tinsley GM et al. Resting metabolic rate in muscular physique athletes: validity of existing methods and development of new prediction equations. Appl Physiol Nutr Metab, 2019. (doi:10.1139/apnm-2018-0412)
- Westerterp KR. Diet induced thermogenesis. Nutr Metab, 2004. (doi:10.1186/1743-7075-1-5)
- FAO/WHO/UNU. Human energy requirements, 2004 (méthode factorielle, niveaux d’activité physique). (www.fao.org)
- American College of Sports Medicine. ACSM’s Guidelines for Exercise Testing and Prescription (équations métaboliques de la marche). (www.acsm.org)
- Hoeger WWK et al. One-mile step count at walking and running speeds. ACSM’s Health & Fitness Journal, 2008. (doi:10.1249/01.FIT.0000298459.30006.8d)
- Herrmann SD et al. 2024 Adult Compendium of Physical Activities. J Sport Health Sci, 2024 (codes 02050–02052). (doi:10.1016/j.jshs.2023.10.010)

## La dépense lue sur tes données

Sur une fenêtre de jours notés, ta dépense est ton apport moyen moins l’énergie que la variation de ton poids représente : la pente de tes pesées (au moins 4 pesées sur 14 jours) × 7700 kcal par kg.

Au-delà de 1,5 % du poids par semaine, la variation est surtout de l’eau : je ne donne pas de chiffre.

Sources :
- Wishnofsky M. Caloric equivalents of gained or lost weight. Am J Clin Nutr, 1958. (doi:10.1093/ajcn/6.5.542)
- Hall KD. What is the required energy deficit per unit weight loss? Int J Obes, 2008. (doi:10.1038/sj.ijo.0803720)
- Helms ER, Aragon AA, Fitschen PJ. Evidence-based recommendations for natural bodybuilding contest preparation: nutrition and supplementation. J Int Soc Sports Nutr, 2014. (doi:10.1186/1550-2783-11-20)

## Le % de masse grasse estimé

Quand tu ne connais pas ton % de masse grasse, je l’estime par l’équation de Deurenberg : 1,20 × IMC + 0,23 × âge − 10,8 × (1 pour un homme, 0 pour une femme) − 5,4, borné entre 8 et 40 % pour un homme, 15 et 50 % pour une femme.

Un corps musclé est lu plus gras qu’il ne l’est : une mesure (impédancemètre, DEXA) vaut toujours mieux.

Sources :
- Deurenberg P, Weststrate JA, Seidell JC. Body mass index as a measure of body fatness: age- and sex-specific prediction formulas. Br J Nutr, 1991. (doi:10.1079/BJN19910073)

## Les repères du corps

**Poids de référence** : je montre le poids idéal comme une fourchette, celle des formules de Hamwi, Devine, Robinson et Miller pour ta taille et ton sexe. Pour un corps en surpoids, je compte les protéines et les lipides sur le poids de Devine (50 kg pour un homme, 45,5 kg pour une femme à 1,52 m, plus 2,3 kg par pouce de 2,54 cm au-dessus) plutôt que sur le poids réel.

**IMC** : poids (kg) ÷ taille (m)², lu avec les seuils adultes de l’OMS : moins de 18,5 maigreur, de 18,5 à 25 normal, de 25 à 30 surpoids, 30 et plus obésité.

**Potentiel musculaire** : le poids le plus lourd qu’une taille peut porter en muscle sans dopage. Homme : taille (cm) − 100 en kg, à 5–6 % de masse grasse, et environ 5 % de plus à 10 %. Femme : un indice de masse non grasse (FFMI) de 21 kg/m², lu à 15 % et à 20 % de masse grasse. C’est un ordre de grandeur, pas une limite physiologique.

Sources :
- Hamwi GJ. Therapy: changing dietary concepts. In : Danowski TS (dir.), Diabetes Mellitus: Diagnosis and Treatment, vol. 1. American Diabetes Association, 1964.
- Devine BJ. Gentamicin therapy. Drug Intell Clin Pharm, 1974 ; 8:650–655.
- Robinson JD et al. Determination of ideal body weight for drug dosage calculations. Am J Hosp Pharm, 1983 ; 40:1016–1019.
- Miller DR et al. Determining ideal body weight. Am J Hosp Pharm, 1983 ; 40:1622.
- Pai MP, Paloucek FP. The origin of the « ideal » body weight equations. Ann Pharmacother, 2000. (doi:10.1345/aph.19381)
- Organisation mondiale de la santé. Obesity: preventing and managing the global epidemic. WHO Technical Report Series 894, 2000. (iris.who.int)
- Berkhan M. Maximum muscular potential of drug-free athletes. Leangains, 2010. (leangains.com)
- Kouri EM et al. Fat-Free Mass Index in Users and Nonusers of Anabolic-Androgenic Steroids. Clin J Sport Med, 1995. (doi:10.1097/00042752-199510000-00003)

## Les macronutriments

**Mon concept** : protéines 1,6 à 2,2 g par kg, lipides 0,8 à 1,2 g par kg (jusqu’à 0,8 g par kg en fin de descente), fibres 15 g pour 1000 kcal, glucides le reste de l’énergie (4 kcal par gramme de protéines ou de glucides, 9 par gramme de lipides).

**Ce que je te propose** : protéines de 1 g par kg sans entraînement à 2 g par kg avec trois séances ou plus par semaine, lipides 1 g par kg, glucides le reste, fibres 15 g pour 1000 kcal. Sans poids connu : 20 % de protéines, 30 % de lipides, 50 % de glucides. Pour un corps en surpoids, je compte les grammes par kg sur le poids de référence.

Sources :
- Morton RW et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults. Br J Sports Med, 2018 (plateau vers 1,6 g/kg, jusqu’à 2,2 g/kg). (doi:10.1136/bjsports-2017-097608)
- Jäger R et al. International Society of Sports Nutrition Position Stand: protein and exercise. J Int Soc Sports Nutr, 2017. (doi:10.1186/s12970-017-0177-8)
- Helms ER et al. 2014 (lipides 15 à 30 % de l’énergie en préparation). (doi:10.1186/1550-2783-11-20)
- Institute of Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. National Academies Press, 2005. (doi:10.17226/10490)

## La méthode des paliers

**Ta maintenance optimisée** est le plus haut apport calorique avec lequel ton poids reste stable. Je la cherche en montant par paliers de 200 kcal (50 g de glucides) tant que ton poids ne monte pas.

**La descente** part de ta maintenance − 200 kcal et ne descend d’un palier que quand ton poids stagne, pour rester autour de 0,5 à 1 % du poids par semaine. **La remontée** après une descente se fait par paliers de +200 kcal. **La prise de masse** se fait à ta maintenance + 200 kcal, sur 4 à 8 mois, avec un point tous les 28 jours. **Le Reset** (une descente puis une remontée sur 4 à 6 semaines) et **la pause** (diet break) répondent à la fatigue d’un déficit.

Ton objectif du jour est ton palier, fixe : les pas ne donnent pas de calories en plus, et un écart ne se rattrape pas les jours suivants, tu reprends simplement ton objectif.

Le pas de 200 kcal, ces durées et l’objectif fixe sont des choix de ma méthode ; les publications ci-dessous en fondent le principe.

Sources :
- Helms ER et al. 2014 (0,5 à 1 % du poids par semaine pour garder le muscle). (doi:10.1186/1550-2783-11-20)
- Trexler ET, Smith-Ryan AE, Norton LE. Metabolic adaptation to weight loss: implications for the athlete. J Int Soc Sports Nutr, 2014. (doi:10.1186/1550-2783-11-7)
- Byrne NM et al. Intermittent energy restriction improves weight loss efficiency in obese men: the MATADOR study. Int J Obes, 2018. (doi:10.1038/ijo.2017.206)
- Iraki J et al. Nutrition Recommendations for Bodybuilders in the Off-Season: A Narrative Review. Sports, 2019. (doi:10.3390/sports7070154)
- Forbes GB. Body fat content influences the body composition response to nutrition and exercise. Ann N Y Acad Sci, 2000. (doi:10.1111/j.1749-6632.2000.tb06482.x)
- Hall KD. Body fat and fat-free mass inter-relationships: Forbes’s theory revisited. Br J Nutr, 2007. (doi:10.1017/S0007114507691946)

## Les pas

Ton cap de pas est un objectif quotidien que tu choisis ; je situe le cap pratique entre 12000 et 20000 pas par jour : au-delà, la marche prend une place que peu de journées tiennent, et il est possible de trop marcher.

Les bénéfices pour la santé augmentent avec les pas puis se stabilisent autour de 8000 à 10000 pas par jour chez l’adulte.

Sources :
- Tudor-Locke C et al. How many steps/day are enough? for adults. Int J Behav Nutr Phys Act, 2011. (doi:10.1186/1479-5868-8-79)
- Paluch AE et al. Daily steps and all-cause mortality: a meta-analysis of 15 international cohorts. Lancet Public Health, 2022. (doi:10.1016/S2468-2667(21)00302-9)

## L’entraînement

**Mon concept d’entraînement** : par muscle et par semaine, 3 à 5 séries pour l’entretenir, 6 à 12 pour le faire progresser, 13 et plus pour une priorité ; des séries de 5 à 15 répétitions, arrêtées à 0 à 2 répétitions de l’échec (RIR) ; 1 min 30 à 2 min de repos sur un exercice d’isolation, 3 à 5 min sur un exercice polyarticulaire.

Sources :
- Schoenfeld BJ, Ogborn D, Krieger JW. Dose-response relationship between weekly resistance training volume and increases in muscle mass: a systematic review and meta-analysis. J Sports Sci, 2017. (doi:10.1080/02640414.2016.1210197)
- Schoenfeld BJ et al. Strength and Hypertrophy Adaptations Between Low- vs. High-Load Resistance Training: A Systematic Review and Meta-analysis. J Strength Cond Res, 2017. (doi:10.1519/JSC.0000000000002200)
- Refalo MC et al. Influence of Resistance Training Proximity-to-Failure on Skeletal Muscle Hypertrophy: A Systematic Review with Meta-analysis. Sports Med, 2023. (doi:10.1007/s40279-022-01784-y)
- Schoenfeld BJ et al. Longer Interset Rest Periods Enhance Muscle Strength and Hypertrophy in Resistance-Trained Men. J Strength Cond Res, 2016. (doi:10.1519/JSC.0000000000001272)
- Grgic J et al. The effects of short versus long inter-set rest intervals in resistance training on measures of muscle hypertrophy: A systematic review. Eur J Sport Sci, 2017. (doi:10.1080/17461391.2017.1340524)

## Les minéraux et vitamines

Je montre les minéraux et vitamines en % des valeurs nutritionnelles de référence de l’Union européenne, celles des étiquettes ; les macronutriments et les fibres en % de tes objectifs.

Sources :
- Règlement (UE) n° 1169/2011 du Parlement européen et du Conseil du 25 octobre 2011 concernant l’information des consommateurs sur les denrées alimentaires, annexe XIII. (eur-lex.europa.eu)

## L’eau

Je te propose au départ 2 litres d’eau par jour (8 verres de 250 ml), que tu changes à ton gré. Les apports de référence européens sont de 2 litres par jour pour une femme et 2,5 litres pour un homme, eau des aliments comprise.

Sources :
- EFSA Panel on Dietetic Products, Nutrition, and Allergies. Scientific Opinion on Dietary Reference Values for water. EFSA Journal, 2010. (doi:10.2903/j.efsa.2010.1459)
