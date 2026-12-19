const english = {
  views: 'Views', galaxy: 'Galaxy', system: 'System', menu: 'Menu', timeControls: 'Time controls',
  changeSpeed: 'Change speed', galaxyMap: 'Galaxy map', mapControls: 'Map controls', selection: 'Selection',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', fitMap: 'Fit', mapHint: 'Drag to pan · Scroll or pinch to zoom',
  intro: 'Explore nearby stars, dispatch fleets, and establish new colonies.',
  language: 'Language', autoLanguage: 'Browser default', continueGame: 'Continue game',
  systemCount: 'Star systems', newGame: 'New game', replaceSave: 'Replace the current game?',
  year: 'Year {value}', science: 'Science: {value}', pause: 'Pause', resume: 'Resume',
  star: 'Star system', nebula: 'Nebula', remnant: 'Supernova remnant', blackHole: 'Black hole', binary: 'Scientific binary',
  owned: 'Your system', neutral: 'Unclaimed', planet: 'Planet', gasGiant: 'Gas giant', asteroid: 'Asteroid', moon: 'Moon',
  population: 'Population', garrison: 'Docked ships', defenses: 'Defenses', energy: 'Base energy',
  visitPending: 'Unvisited', visited: 'Visited', openSystem: 'Open system', ships: '{count} ships',
  destination: 'Destination', shipCount: 'Ships to send', launch: 'Launch fleet', redirect: 'Change course', stop: 'Stop fleet',
  stopState: 'Stopped in deep space', movingOwn: 'En route to friendly system: {name}',
  movingNeutral: 'En route to unclaimed system: {name}', movingEnemy: 'En route to enemy system: {name}',
  arrival: 'Arrives in {value} years', flight: '{distance} ly · {years} years',
  slots: '{unlocked}/{capacity} slots unlocked', uncolonized: 'Unsettled', noSurface: 'No settlement sites',
  station: 'Space station', buildStation: 'Build station ({count} ships)',
  settleShips: 'Settle with {count} ships', settlePopulation: 'Transfer 1 population',
  scientificHint: 'Send a fleet here to establish a station.',
  fleetLaunched: 'Fleet dispatched.', fleetRedirected: 'Course updated.', fleetStopped: 'Fleet stopped.',
  colonyFounded: 'Colony founded.', stationBuilt: 'Station established.',
  invalidOrder: 'This order is not available.', invalidDestination: 'Choose a different destination.',
  invalidFleet: 'This fleet is no longer available for the order.', invalidShipCount: 'Choose a valid number of ships.',
  invalidSystem: 'This system cannot be settled.', invalidColony: 'This site cannot be settled.',
  noPopulation: 'There is no colony that can spare population.', notEnoughShips: 'There are not enough docked ships.',
  saveUnavailable: 'Local storage is unavailable. Progress may not be saved.',
  saveUnreadable: 'The current save could not be loaded.',
};

const french = {
  views: 'Vues', galaxy: 'Galaxie', system: 'Système', menu: 'Menu', timeControls: 'Contrôles du temps',
  changeSpeed: 'Changer la vitesse', galaxyMap: 'Carte galactique', mapControls: 'Contrôles de la carte', selection: 'Sélection',
  zoomIn: 'Zoom avant', zoomOut: 'Zoom arrière', fitMap: 'Recentrer', mapHint: 'Glisser pour déplacer · Molette ou pincement pour zoomer',
  intro: 'Explorez les étoiles proches, envoyez des flottes et établissez de nouvelles colonies.',
  language: 'Langue', autoLanguage: 'Langue du navigateur', continueGame: 'Reprendre la partie',
  systemCount: 'Systèmes stellaires', newGame: 'Nouvelle partie', replaceSave: 'Remplacer la partie en cours ?',
  year: 'Année {value}', science: 'Science : {value}', pause: 'Pause', resume: 'Reprendre',
  star: 'Système stellaire', nebula: 'Nébuleuse', remnant: 'Rémanent de supernova',
  blackHole: 'Trou noir', binary: 'Binaire scientifique', owned: 'Votre système', neutral: 'Non revendiqué',
  planet: 'Planète', gasGiant: 'Géante gazeuse', asteroid: 'Astéroïde', moon: 'Lune',
  population: 'Population', garrison: 'Vaisseaux à quai', defenses: 'Défenses', energy: 'Énergie de base',
  visitPending: 'Non visité', visited: 'Visité', openSystem: 'Ouvrir le système', ships: '{count} vaisseaux',
  destination: 'Destination', shipCount: 'Vaisseaux à envoyer', launch: 'Envoyer la flotte', redirect: 'Changer de cap', stop: 'Arrêter la flotte',
  stopState: 'À l’arrêt dans l’espace', movingOwn: 'En route vers un système allié : {name}',
  movingNeutral: 'En route vers un système neutre : {name}', movingEnemy: 'En route vers un système ennemi : {name}',
  arrival: 'Arrivée dans {value} ans', flight: '{distance} al · {years} ans',
  slots: '{unlocked}/{capacity} emplacements débloqués', uncolonized: 'Non colonisé', noSurface: 'Aucun site de colonisation',
  station: 'Station spatiale', buildStation: 'Construire une station ({count} vaisseaux)',
  settleShips: 'Coloniser avec {count} vaisseaux', settlePopulation: 'Transférer 1 point de population',
  scientificHint: 'Envoyez une flotte dans ce système pour y établir une station.',
  fleetLaunched: 'Flotte envoyée.', fleetRedirected: 'Cap modifié.', fleetStopped: 'Flotte arrêtée.',
  colonyFounded: 'Colonie fondée.', stationBuilt: 'Station établie.',
  invalidOrder: 'Cet ordre n’est pas disponible.', invalidDestination: 'Choisissez une autre destination.',
  invalidFleet: 'Cette flotte n’est plus disponible pour cet ordre.', invalidShipCount: 'Choisissez un nombre de vaisseaux valide.',
  invalidSystem: 'Ce système ne peut pas être colonisé.', invalidColony: 'Ce site ne peut pas être colonisé.',
  noPopulation: 'Aucune colonie ne peut céder de population.', notEnoughShips: 'Il n’y a pas assez de vaisseaux à quai.',
  saveUnavailable: 'Le stockage local est indisponible. La progression risque de ne pas être sauvegardée.',
  saveUnreadable: 'La partie en cours n’a pas pu être chargée.',
};

export function resolveLanguage(preference, browserLanguages) {
  if (preference === 'fr' || preference === 'en') return preference;
  for (const locale of browserLanguages) {
    const language = locale.toLowerCase().split('-')[0];
    if (language === 'fr' || language === 'en') return language;
  }
  return 'en';
}

export function translator(language) {
  const dictionary = language === 'fr' ? french : english;
  return (key, values = {}) => (dictionary[key] ?? english[key] ?? key)
    .replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}
