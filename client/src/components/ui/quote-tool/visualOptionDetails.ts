/** Original concept imagery, not photographs of a prior customer installation. */
export const visualOptionDetails:Record<string,Record<string,{image?:string;label?:string;description:string}>>={
  location:{
    standard:{image:"standard",label:"TV on a regular wall",description:"Away from a fireplace."},
    fireplace:{image:"fireplace",label:"TV above the fireplace",description:"Over the mantel."},
  },
  mount:{
    customer:{label:"I have my own TV mount",description:"We check that it fits your TV."},
    fixed:{image:"fixed",label:"TV flat to the wall",description:"Stays close to the wall."},
    tilting:{image:"tilting",label:"TV tilts down",description:"Useful when the TV is up high."},
    fullMotion:{image:"full-motion",label:"TV swivels toward you",description:"Pull it out and turn it left or right."},
  },
  wires:{
    visible:{image:"visible-wires",label:"Wires show",description:"Cords hang below the TV."},
    cover:{image:"cord-cover",label:"I already have a cord cover",description:"You provide the cover. We review installation."},
    "outlet-near":{image:"hidden-outlet",label:"Outlet nearby",description:"Clean look; nearby outlet within 1–2 feet."},
    "outlet-far":{image:"hidden-outlet",label:"Outlet farther away",description:"Clean look; existing outlet farther away."},
    "outlet-unknown":{image:"hidden-outlet",label:"Not sure how far",description:"Clean look; we check outlet distance."},
  },
  wall:{
    drywall:{label:"Regular painted wall",description:"Drywall."},
    brick:{label:"Brick or stone wall",description:"Hard masonry."},
    highrise:{label:"Metal studs or high-rise",description:"Building construction may need a check."},
  },
  removal:{
    yes:{label:"Yes, take down the old TV",description:"An existing TV must come off the wall."},
    no:{label:"No, the wall is empty",description:"Nothing to take down."},
  },
};
