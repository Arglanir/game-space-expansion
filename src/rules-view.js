/*
 * Copyright : Cédric Mayer, 2026
 * File : rules-view.js
 * Description : Localized in-game rules and illustrations of interface symbols.
 */

import { conflict } from '../config/conflict.js';
import { buildings, development } from '../config/development.js';
import { gameConfig } from '../config/game.js';
import { buildingIcon, siteGlyph } from './development-view.js';
import { escapeHtml } from './i18n.js';

const legend = {
  en: {
    title: 'Visual guide', navigation: 'Navigation buttons', buildings: 'Building icons',
    galaxyButton: 'Open the strategic map and give fleet orders.',
    systemButton: 'Inspect the selected system’s worlds and manage its colonies.',
    researchButton: 'Spend science on technology upgrades.',
    fleetsButton: 'List your fleets and find them on the map.',
    journalButton: 'Read recent events and achievements. Achievements are shown in gold.',
    menuButton: 'Resume the game, start a new one, open the rules or change settings.',
    star: 'A regular star system.',
    scientific: 'A scientific system: a nebula, supernova remnant, black hole or unusual binary.',
    factions: 'Ownership colors',
    colors: 'Mint is your faction; the other colors represent rival factions. A neutral system uses the default color for its shape. Select a marker to read its owner.',
    unvisited: 'The question mark means the interior is hidden until your first visit.',
    opportunity: 'The plus sign marks one of your systems with a free building slot or a settlement opportunity you can use.',
    shipyard: 'The ⛭ sign marks a free shipyard, and ⚙ that it is building a ship',
    defense: 'The 🛡 sign indicates that the system owns a defensive installation.',
    danger: 'The coral ring marks a pirate raid or a battle in orbit.',
    selected: 'A dashed outline marks the selected system.',
    fleet: 'The triangle shows a fleet. The number is your actual ship count or the number detected for a rival. A marker next to a system can be a docked fleet; check its status.',
    links: 'Dashed links', linkEffect: 'Faint links connect nearby systems as guides. Fleets are not restricted to these paths.',
    course: 'Selected course', courseEffect: 'The solid mint line shows the selected friendly fleet’s current route or pursuit.',
    controls: 'Map controls', controlEffect: '− and + zoom out and in. Fit shows the whole galaxy. When markers overlap, tap again or use ‹ and › to cycle through them.',
    time: 'Time and resources', timeEffect: '×1 is normal speed. Gold numbers show credits; blue numbers show science. Energy and production are shown in the system view.',
    planet: 'A round world that can be settled. Its color is decorative; read the climate label for growth conditions.',
    moon: 'A smaller sphere, listed next to its parent world. It can be settled.',
    asteroid: 'An irregular body that can be settled.',
    gasGiant: 'A ringed world with no surface to settle. Its moons can be settled.',
    station: 'An artificial settlement with one building slot.',
  },
  fr: {
    title: 'Légende visuelle', navigation: 'Boutons de navigation', buildings: 'Icônes des bâtiments',
    galaxyButton: 'Ouvrir la carte stratégique et donner des ordres aux flottes.',
    systemButton: 'Examiner les mondes du système sélectionné et gérer ses colonies.',
    researchButton: 'Dépenser la science pour améliorer vos technologies.',
    fleetsButton: 'Consulter la liste de vos flottes et les retrouver sur la carte.',
    journalButton: 'Lire les événements récents et les succès. Les succès sont affichés en doré.',
    menuButton: 'Reprendre la partie, en lancer une nouvelle, lire les règles ou modifier les paramètres.',
    star: 'Un système stellaire ordinaire.',
    scientific: 'Un système scientifique : nébuleuse, rémanent de supernova, trou noir ou étoile binaire inhabituelle.',
    factions: 'Couleurs des factions',
    colors: 'Le vert menthe indique votre faction ; les autres couleurs représentent les rivaux. Un système neutre utilise la couleur par défaut de sa forme. Sélectionnez un marqueur pour lire le nom de son propriétaire.',
    unvisited: 'Le point d’interrogation indique que l’intérieur est masqué jusqu’à la première visite.',
    opportunity: 'Le signe plus marque l’un de vos systèmes où vous pouvez construire ou fonder une colonie.',
    shipyard: 'Le signe ⛭ indique un chantier spatial, et ⚙ qu’il est en train d’assembler un vaisseau.',
    defense: 'Le signe 🛡 indique que le système possède au moins une installation de défense.',
    danger: 'Le cercle corail signale un raid pirate ou un combat en orbite.',
    selected: 'Le contour en pointillés marque le système sélectionné.',
    fleet: 'Le triangle représente une flotte. Le nombre indique votre effectif réel ou l’effectif détecté chez un rival. Un marqueur près d’un système peut être une flotte à quai ; vérifiez son état.',
    links: 'Liens en pointillés', linkEffect: 'Les liens discrets entre systèmes proches servent de repères. Les flottes ne sont pas limitées à ces trajets.',
    course: 'Trajet sélectionné', courseEffect: 'La ligne continue vert menthe indique la route ou la poursuite de la flotte alliée sélectionnée.',
    controls: 'Commandes de la carte', controlEffect: '− et + règlent le zoom. Recentrer affiche toute la galaxie. Si des marqueurs se superposent, touchez-les à nouveau ou utilisez ‹ et › pour les parcourir.',
    time: 'Temps et ressources', timeEffect: '×1 est la vitesse normale. Les nombres dorés indiquent les crédits ; les nombres bleus, la science. L’énergie et la production sont indiquées dans la vue Système.',
    planet: 'Un monde rond que l’on peut coloniser. Sa couleur est décorative ; le libellé du climat indique les conditions de croissance.',
    moon: 'Une petite sphère affichée à côté de son astre parent. On peut la coloniser.',
    asteroid: 'Un corps irrégulier que l’on peut coloniser.',
    gasGiant: 'Un monde entouré d’un anneau, sans surface habitable. Ses lunes peuvent être colonisées.',
    station: 'Une colonie artificielle avec un emplacement de bâtiment.',
  },
};

function ruleSections(language, format) {
  const { secondsPerYear, timeSpeeds, shipSpeed, startingShips, startingPopulation,
    starSpacing, populationCapacity, colonyShipCost, stationShipCost, firstVisitScience } = gameConfig;
  const speeds = timeSpeeds.map(speed => `×${speed}`).join(', ');
  const spacing = `${starSpacing.min}–${starSpacing.max}`;
  const slots = `${populationCapacity.min}–${populationCapacity.max}`;
  const { firstMultiplier, lastMultiplier } = conflict.achievements;
  return language === 'fr' ? [
    ['Temps et ordres de flotte', [
      `Le temps avance en continu : une année de jeu dure ${secondsPerYear} secondes à ×1. Vitesses : ${speeds}. Le menu, la pause manuelle et le passage en arrière-plan arrêtent la simulation. La pause automatique sur les arrivées, attaques et raids se règle dans Paramètres.`,
      `Les systèmes proches sont espacés de ${spacing} années-lumière. La vitesse initiale est de ${format(shipSpeed)} al/an ; la recherche peut dépasser la vitesse de la lumière.`,
      'Sélectionnez une flotte en orbite pour envoyer une partie ou la totalité de ses vaisseaux. En route, elle peut changer de cap, s’arrêter, rallier une flotte alliée ou intercepter un rival détecté. Sur ordinateur, survolez un système pour l’inspecter ; sur écran tactile, maintenez le doigt sur un marqueur. Glissez pour déplacer la carte, pincez ou utilisez la molette pour zoomer.',
      'Un intercepteur recalcule son point de rencontre si la cible change de cap. S’il ne peut la rejoindre avant son arrivée, il se dirige vers sa destination et peut la suivre en orbite. S’il perd le contact avec une cible ennemie, il s’arrête. Au contact, les flottes alliées fusionnent et les flottes rivales se battent.',
    ]],
    ['Exploration et détection', [
      `La première visite de chaque système rapporte ${firstVisitScience} points de science à votre faction. Les mondes, bâtiments et bonus locaux restent cachés jusque-là. Le propriétaire et les statistiques publiques restent visibles ; les technologies rivales restent secrètes.`,
      'Le camouflage réduit l’effectif affiché d’une flotte adverse ; en dessous d’un vaisseau détecté, le contact disparaît. La détection compense le camouflage. Des flottes proches de la même faction, allant dans des directions compatibles ou à l’arrêt, peuvent révéler leur présence ensemble. Elles restent séparées et leur force ne change pas.',
      'L’estimation de défense d’un système exprime sa puissance en équivalents vaisseaux, selon les technologies de l’observateur.',
    ]],
    ['Colonies et stations', [
      `Votre système de départ possède ${startingPopulation} points de population, ${startingShips} vaisseaux et une usine. Sur une planète, une lune ou un astéroïde, une nouvelle colonie commence à 1 point de population et un emplacement. La population croît à un rythme constant jusqu’à sa capacité ; chaque point entier débloque un emplacement. La capacité de base est généralement de ${slots} emplacements. Le climat et la recherche modifient la capacité et la croissance.`,
      `Après l’arrivée, choisissez un site libre. Coloniser consomme ${colonyShipCost} vaisseaux à quai après confirmation, dans un système neutre ou dans l’un de vos systèmes. Une colonie établie peut aussi transférer 1 point de population à un autre site du même système : priorité au plus grand nombre d’emplacements libres, puis à la population. Le donneur doit conserver au moins 1 point.`,
      'Si aucun donneur n’a d’emplacement libre, le plus peuplé perd son dernier bâtiment construit, ou la construction qui réservait l’emplacement est annulée et remboursée. Il faut à nouveau débloquer cet emplacement pour y construire.',
      `Un système peut accueillir plusieurs stations. Chacune coûte ${stationShipCost} vaisseaux multipliés par le nombre de stations présentes après sa construction (${stationShipCost}, ${stationShipCost * 2}, ${stationShipCost * 3}…). Une station peut revendiquer un système sans site habitable. Elle fournit 1 point de population, un emplacement et l’énergie nécessaire pour l’alimenter. Elle peut être détruite en combat. Une station scientifique peut bonifier la production de son laboratoire.`,
    ]],
    ['Économie et recherche', [
      'Les crédits et la science sont partagés dans l’empire. Les usines fournissent du travail de construction local et des crédits ; les laboratoires produisent la science. Vous commencez avec une réserve de crédits. Chaque colonie ou station fournit aussi un revenu et une production de base.',
      'Bâtiments et vaisseaux utilisent deux files qui partagent la production locale lorsqu’elles peuvent toutes deux avancer. Les crédits sont débités à la commande, un bâtiment réserve son emplacement et une annulation rembourse les éléments inachevés. Il faut un chantier spatial pour produire des vaisseaux ; les chantiers supplémentaires accélèrent la production. La file de vaisseaux attend si le dernier chantier est perdu.',
      'Les centrales alimentent le système, et chaque planète, lune ou astéroïde colonisé fournit aussi de l’énergie. Un déficit réduit la production des bâtiments. Une installation défensive protège le système. Certains sites bonifient un type de bâtiment.',
      `Dans la vue Recherche, un point de science coûte ${development.scienceCostPerSystem} crédits multipliés par le nombre de systèmes que vous possédez. Le bouton achète en un clic autant de points entiers que vos crédits le permettent et vous laisse le reste. Il faut posséder au moins un système pour acheter de la science.`,
      'Les voies de recherche n’ont pas de niveau maximal et leur coût augmente de façon exponentielle. L’adaptation au froid ou au chaud améliore la capacité et la croissance ; un climat extrême peut empêcher toute croissance au départ. Les autres voies améliorent la vitesse, la puissance des flottes, les revenus, la défense planétaire, l’énergie, le camouflage et la détection.',
    ]],
    ['Combats et victoire', [
      'Les pirates réduisent les revenus du système jusqu’à ce qu’une flotte ou des défenses les éliminent. Les flottes rivales présentes dans un système neutre doivent se départager avant de pouvoir coloniser.',
      'En orbite d’un système occupé, les vaisseaux et les défenses locales ripostent. Les pertes et les dégâts sont progressifs et aléatoires, ciblent plus souvent les vaisseaux et les défenses, et augmentent avec la force engagée. Si les attaquants survivent et que le défenseur ne dispose plus ni de défenses ni de vaisseaux, le système change de camp.',
      'La conquête conserve les colonies et bâtiments survivants, mais efface les commandes de production de l’ancien propriétaire. La destruction d’une station lors d’un siège peut rendre le système neutre.',
      'Vous gagnez par domination quand tous les adversaires ont perdu à la fois leurs systèmes et leurs flottes. Vous êtes éliminé si vous perdez les deux. La partie se met en pause au résultat et vous pouvez choisir de continuer. Dans une partie personnalisée à zéro adversaire, les pirates restent présents mais il n’y a pas de victoire par domination.',
      'Les scénarios de campagne ont chacun leur propre objectif et se jouent sans raids pirates. Le record indique le nombre d’années de jeu nécessaires pour atteindre l’objectif.',
    ]],
    ['Succès et adversaires', [
      'Les succès rapportent des crédits ou de la science : visiter tous les systèmes, conquérir lors de 1, 3, 9, 27… attaques réussies, coloniser 2, 4, 8, 16… systèmes, peupler entièrement 1, 4, 16, 64… planètes ou atteindre les niveaux 3, 6, 9, 12… en recherche. Le système d’origine compte pour la colonisation ; seules les premières revendications par colonisation comptent, pas les conquêtes. Une planète est entièrement peuplée à sa capacité idéale.',
      'Si le prochain palier est impossible dans cette partie, le journal indique le dernier palier atteignable comme maximum.',
      `À partir de trois factions au départ, la première à franchir chaque palier reçoit ×${format(firstMultiplier)}. La dernière faction encore active à le franchir reçoit ×${format(lastMultiplier)} une fois toutes les autres factions actives passées ; les factions éliminées ne bloquent pas le bonus.`,
      'L’IA basique développe d’abord son monde natal, privilégie l’énergie, ne construit pas de laboratoire et ne fait pas de recherche. Elle colonise des systèmes neutres proches puis choisit des cibles ennemies au hasard. L’IA avancée fait de la recherche et choisit ses attaques selon la distance et les forces en présence. Le mode Mixte alterne ces deux profils.',
    ]],
  ] : [
    ['Time and fleet orders', [
      `Time runs continuously: one game year takes ${secondsPerYear} seconds at ×1. Speeds: ${speeds}. The menu, manual pause and putting the app in the background stop the simulation. Settings can also pause on arrivals, attacks and raids.`,
      `Nearby systems are ${spacing} light-years apart. Fleets start at ${format(shipSpeed)} light-years per year; research can take them faster than light.`,
      'Select a docked fleet to dispatch some or all of its ships. In flight, a fleet can change course, stop, rendezvous with a friendly fleet or intercept a detected rival. Hover over a system to inspect it with a mouse, or press and hold on a touch screen. Drag to pan the map; scroll or pinch to zoom.',
      'A pursuer recalculates its meeting point if the target changes course. If it cannot catch the target before arrival, it heads for the destination and can follow it into orbit. Losing detection of a hostile target stops the pursuer. On contact, friendly fleets merge and rivals fight.',
    ]],
    ['Exploration and detection', [
      `Your faction earns ${firstVisitScience} science on its first visit to each system. Worlds, buildings and local bonuses are hidden until then. Ownership and public statistics are visible; rival technologies are private.`,
      'Camouflage lowers the ship count seen by rivals; a contact disappears below one detected ship. Detection counters camouflage. Nearby fleets of the same faction with compatible headings, or both stopped, can reveal each other’s presence. They remain separate and their combat strength does not change.',
      'A system’s defense estimate gives its strength in equivalent ships, based on the observer’s technologies.',
    ]],
    ['Colonies and stations', [
      `Your home system begins with ${startingPopulation} population, ${startingShips} ships and a factory. On a planet, moon or asteroid, a new colony starts at 1 population and one slot. Population grows steadily until capacity; each whole population point unlocks a slot. Base capacity is usually ${slots} slots. Climate and research affect capacity and growth.`,
      `After arrival, choose an empty site. Settling uses ${colonyShipCost} docked ships after confirmation, in an unclaimed system or one you control. You can also transfer 1 population from an existing colony in the same controlled system: most free slots first, then highest population. The donor must keep at least 1 population.`,
      'If no donor has a free slot, the most populous colony loses its newest building, or the queued construction reserving that slot is cancelled and refunded. The slot must be unlocked again before it can be used.',
      `A system can host several stations. Each costs ${stationShipCost} ships times the number of stations present after construction (${stationShipCost}, ${stationShipCost * 2}, ${stationShipCost * 3}…). A station can claim a system without a settlement site. It provides 1 population, one slot and enough energy to power it. It can be destroyed in combat. A scientific station can boost its lab’s output.`,
    ]],
    ['Economy and research', [
      'Credits and science are shared by the empire. Factories provide local construction work and credits; labs generate science. You begin with a credit reserve. Every colony or station also provides baseline income and construction work.',
      'Buildings and ships have separate queues that share local work when both can run. Orders cost credits upfront, buildings reserve slots and cancellation refunds unfinished items. A shipyard unlocks shipbuilding; extra yards make it faster. The ship queue waits if you lose the last yard.',
      'Power plants supply energy to the system. Every settled planet, moon or asteroid contributes energy too. A shortfall reduces building output. Defense installations protect the system. Some sites boost a particular building type.',
      `In the Research view, one science point costs ${development.scienceCostPerSystem} credits times the number of systems you own. The button buys as many whole points as you can afford in one click, and you keep any leftover credits. You must own at least one system to buy science.`,
      'Research levels are unlimited, with exponentially rising costs. Cold and heat adaptation improve capacity and growth; extreme climates can initially stop growth. Other lines improve interstellar speed, fleet strength, income, planetary defense, energy, camouflage and detection.',
    ]],
    ['Combat and victory', [
      'Pirates reduce a system’s income until its defenders or a fleet defeat them. Rival fleets in an unclaimed system must fight before either can settle.',
      'In orbit around an owned system, local ships and defenses counterattack. Losses and damage are gradual and random, favor ships and defenses as targets, and increase with the strength committed. If attackers survive and the defender has no ships or defenses left, the whole system changes hands.',
      'Conquest preserves surviving structures and colonies but clears the previous owner’s production orders. A station destroyed during a siege may leave the system unclaimed.',
      'Win by domination when all opponents have lost both their systems and fleets. You are eliminated if you lose both. The game pauses at the outcome and you can choose to continue. In a custom game with zero opponents, pirates remain but there is no domination result.',
      'Campaign scenarios each have their own objective and are played without pirate raids. Records measure how many game years elapsed before the objective was reached.',
    ]],
    ['Achievements and opponents', [
      'Achievements award credits or science: visit all systems, win 1, 3, 9, 27… attacks, settle 2, 4, 8, 16… systems, fully populate 1, 4, 16, 64… planets, or reach research levels 3, 6, 9, 12…. The home system counts as settled; only first-time claims by settlement count, not conquests. A planet is fully populated at its ideal capacity.',
      'If the next milestone is impossible in the current game, the log marks the last attainable milestone as the maximum.',
      `With at least three starting factions, the first to reach a milestone gets ×${format(firstMultiplier)}. The last active faction to reach it gets ×${format(lastMultiplier)} once all other active factions have reached it. Eliminated factions do not block this bonus.`,
      'Basic AI develops its homeworld first, prioritizes power, and neither builds labs nor researches. It settles nearby unclaimed systems, then attacks randomly chosen rivals. Advanced AI researches and chooses attacks based on distance and relative strength. Mixed alternates the two profiles.',
    ]],
  ];
}

function visualGuide(language, text) {
  const copy = legend[language];
  const marker = (classes = '', attributes = '') => `<span class="star ${classes}" ${attributes} aria-hidden="true"></span>`;
  const line = (className = '') => `<svg class="route-symbol" viewBox="0 0 46 12" aria-hidden="true"><line class="${className}" x1="1" y1="6" x2="45" y2="6" /></svg>`;
  const swatches = [conflict.playerColor, ...conflict.factionColors]
    .map(color => `<span style="--faction-color:${color}"></span>`).join('');
  const example = (symbol, label, description) => `<div><dt>${symbol}<span>${escapeHtml(label)}</span></dt><dd>${escapeHtml(description)}</dd></div>`;
  const navigationExamples = [
    ['galaxy', 'galaxy', copy.galaxyButton],
    ['system', 'system', copy.systemButton],
    ['lab', 'research', copy.researchButton],
    ['fleets', 'fleetMenu', copy.fleetsButton],
    ['journal', 'campaignLog', copy.journalButton],
    ['menu', 'menu', copy.menuButton],
  ].map(([icon, label, description]) => example(
    `<svg class="view-icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#${icon}-icon"/></svg>`, text(label), description));
  const mapExamples = [
    [marker(), text('star'), copy.star],
    [marker('scientific'), text('scienceSystems'), copy.scientific],
    [`<span class="faction-swatches" aria-hidden="true">${swatches}</span>`, copy.factions, copy.colors],
    [marker('unvisited'), text('visitPending'), copy.unvisited],
    [marker('has-room', `style="--faction-color:${conflict.playerColor}"`), text('settlementOpportunity'), copy.opportunity],
    [marker('has-shipyard-free', `style="--faction-color:${conflict.playerColor}"`), text('shipyardLegend'), copy.shipyard],
    [marker('has-defense', `style="--faction-color:${conflict.playerColor}"`), text('defenseLegend'), copy.defense],
    [marker('danger'), text('systemDanger'), copy.danger],
    [marker('', 'data-selected'), text('selection'), copy.selected],
    ['<span class="fleet" aria-hidden="true">▲ 4</span>', text('fleetMenu'), copy.fleet],
    [line(), copy.links, copy.linkEffect],
    [line('selected-course'), copy.course, copy.courseEffect],
    ['<span aria-hidden="true">− / +</span>', copy.controls, copy.controlEffect],
    ['<span aria-hidden="true">×1</span>', copy.time, copy.timeEffect],
  ];
  const siteExamples = Object.entries({ planet: 210, moon: 42, asteroid: 32, gasGiant: 315, station: 0 })
    .map(([type, hue]) => example(siteGlyph(type, hue), text(type), copy[type]));
  const buildingExamples = Object.keys(buildings).map(type =>
    `<div><dt>${buildingIcon(type, text)}</dt><dd>${escapeHtml(text(`${type}Effect`))}</dd></div>`);
  return `<details><summary>${copy.title}</summary>
    <h2>${copy.navigation}</h2><dl class="rules-legend">${navigationExamples.join('')}</dl>
    <h2>${text('galaxyMap')}</h2><dl class="rules-legend">${mapExamples.map(values => example(...values)).join('')}</dl>
    <h2>${text('system')}</h2><dl class="rules-legend">${siteExamples.join('')}</dl>
    <h2>${copy.buildings}</h2><dl class="rules-legend">${buildingExamples.join('')}</dl>
  </details>`;
}

export function renderRulesView(container, { language, text, format }) {
  const sections = ruleSections(language, format).map(([title, rules]) =>
    `<details><summary>${escapeHtml(title)}</summary><ul>${rules.map(rule => `<li>${escapeHtml(rule)}</li>`).join('')}</ul></details>`);
  container.innerHTML = visualGuide(language, text) + sections.join('');
}
