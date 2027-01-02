// lines.js: what the two bartenders say. window.BarLines = { rachel: { when: [...] }, debra: { when: [...] } }, each line 'face|text'. {name} is the player,
// {front} their front nine in words ("3 under"). Edit freely: keep a line under about 110 characters, and its face one the bartender has (STAFF in bar.js).
//
// RACHEL means every word kindly, and that is what hurts. Thirty-one, never broken 130, in love with everybody's swing. Her dog is called Mulligan because he was
//   her second try at a dog. Goes on terrible first dates and reports back. Believes in horoscopes, glitter and you.
// DEBRA has worked this bar since it had ashtrays. Three ex-husbands, all golfers, all sliced (Gary, Dale and the other Gary). Bowls on Tuesdays (a 212 average),
//   has one good knee, hates the Packers and likes about four people. If she insults you, you may be one of them.
//
// when: greet (in from the title or after a round), turn (in between 9 and 10: turnGood, turnOk, turnBad by the front nine), order (anything), order_<item> (that
// one), many (a fourth and more), cheers, good / bad (the die), bad_whiskey, limit (a second roll), buy (bought for others), treat (a friend bought you one),
// tv (the game up close), chat (a tap on her), poke (tapped again and again)
// and at the games (games.js): liar_bid, liar_call, liar_lost (she took a strike), game_win (she won), game_lose (you beat her), throw_good / throw_bad (her bag or
// dart), race_pay (she rolled a scratched pony), race_won / race_lost (the ponies paid her / paid you), pin_good / pin_bad, solo_best / solo_miss, pull_none / pull_win / pull_big, bet_win / bet_lose, broke (out of peanuts), juke
window.BarLines = {
  rachel: {
    greet: [
      'happy|Look who it is! Best swing in Stockton. Sit anywhere, hon.',
      'laugh|You made it! I was this close to talking to the pretzels.',
      'wink|Hey, {name}! I saved you every stool.',
      'happy|{name}! I was just telling somebody about you. Don’t worry, they didn’t believe me.',
      'laugh|There’s my favorite! I say that to everyone, but with you I had to think about it least.',
      'calm|Come in, come in. You look like a person who’s about to forgive a putter.',
      'think|Is that a new shirt? No? Well, it’s new to somebody.',
      'happy|My horoscope said a handsome stranger. But you’re here, and that’s nice too!',
      'shock|{name}! Mulligan barked at your name this morning. My dog. He’s a very good judge.',
      'wink|Sit, sit! You’ve got that glow. Is it sunburn? It’s sunburn.',
      'laugh|You’re just in time. My date cancelled, so you get my whole personality.',
      'calm|Hi, hon. You walked in like somebody who counts all their strokes. I respect that so much.',
      'happy|Yay, company! Debra says hello. She didn’t, but I could tell she wanted to.'
    ],
    turn: [
      'happy|Halfway! That’s the most anybody can ask of you.',
      'laugh|Nine down! And look at you, still walking and everything.',
      'wink|The back nine doesn’t know what you did on the front. I won’t tell it.',
      'think|I always say the first nine are practice. I say it about the second nine too.'
    ],
    turnGood: [
      'shock|{front}?! {name}! Who ARE you, and what did you do with the other one?',
      'laugh|{front}! I’m telling my mother. She doesn’t know you, but she’ll be so proud.',
      'happy|{front} at the turn! Don’t think about it. Don’t think about it at all. Are you thinking about it?',
      'wink|{front}! Do me a favor and stop right there. Just go home a legend.'
    ],
    turnOk: [
      'calm|{front}! That’s a real number. People have had worse. I’ve had it on one hole.',
      'happy|{front}, and you’re still smiling. Well. Your mouth is.',
      'think|{front}. You know what that is? That’s room to be amazing. Or not! Either way I’m here.'
    ],
    turnBad: [
      'calm|{front}. Oh, hon. You know who doesn’t care about your score? Mulligan. He’s a dog.',
      'think|{front}? Well, you got to enjoy more of the golf course than most people do.',
      'shock|{front}! No, no, it’s good. It’s a big, healthy number.',
      'happy|{front}! Somebody has to make the others feel better, and you’re so generous that way.'
    ],
    order: [
      'wink|Coming right up. You earned it, whatever you shot.',
      'laugh|Great choice! I say that to everybody, but I mean it with you.',
      'calm|One of those, and zero judgment. Okay, a little judgment.',
      'happy|Made with love! And whatever was already in the glass.',
      'think|Ooh. My last date ordered that. He’s in Iowa now.',
      'laugh|You order with such confidence! Have you tried that on the greens?',
      'wink|I put a little extra in there. I won’t say of what.',
      'happy|Look at you, making a decision and sticking with it. Your caddie would cry.',
      'calm|Here you go, hon. Calories don’t count if you walked. You took a cart? Well, still.',
      'shock|That was my guess! I’m a little psychic. I also saw you in the water on 4.'
    ],
    order_hot_dog: [
      'think|One Choker! It’s named after the food. Mostly. Hardly ever after the person.',
      'happy|A Choker! It’s been rolling on that warmer since Thursday, so it’s had more practice than you.',
      'wink|Chew slowly, hon. Nobody here knows the Heimlich. Debra knows it and won’t do it.',
      'laugh|The Choker! Every time I serve one, somebody three-putts. Isn’t that funny?'
    ],
    order_beer: [
      'happy|One cold beer! That pairs beautifully with a three-putt.',
      'wink|A beer! It’s like confidence, but you can see the bottom of it.',
      'laugh|Foam on top, just like your ponds. I mean the course’s ponds. You’re just in them a lot.',
      'calm|Here’s your beer. It has excellent balance. You could learn so much from it.'
    ],
    order_whiskey: [
      'shock|Whiskey? At golf? Oh, you’re brave. I use that word a lot for people who get hurt.',
      'think|Whiskey it is. My last boyfriend drank whiskey. He thought I was two people and liked us both.',
      'calm|Okay. One whiskey. I’m going to hold your car keys and your driver.',
      'wink|Ooh, the brown one! That’s the one that tells you you can carry the creek.'
    ],
    order_soda: [
      'happy|A soda! Mulligan likes the can. He doesn’t drink it, he just respects it.',
      'laugh|A soda! Somebody’s planning on remembering this round. That’s so brave.',
      'calm|Good for you, hon. Now there’s nothing to blame it on, and I think that’s beautiful.'
    ],
    order_burger: [
      'happy|One burger! Big, messy and falling apart in the middle. No, the burger.',
      'think|The cook asked who it’s for. I said {name}, and he put the good cheese back.',
      'laugh|A burger! You’re the only one today who’s found the meat of anything.'
    ],
    order_pretzel: [
      'laugh|A pretzel! It’s all twisted up and it still looks happy. It’s basically your follow-through.',
      'wink|One pretzel. I named this one. I’m not telling you what, or you won’t eat him.',
      'calm|Soft, salty and a little bit bent. I’ve dated that.'
    ],
    many: [
      'shock|Wow! Somebody came hungry!',
      'laugh|I’m going to need a bigger tab!',
      'happy|Another! You know, most people would be embarrassed. You’re so free.',
      'calm|I’m not counting, hon. The computer is. The computer’s worried.',
      'think|At this rate I can finally get Mulligan his teeth done.'
    ],
    cheers: [
      'happy|Cheers! May your next one find the short grass!',
      'laugh|Cheers! To the ones that stayed in bounds! Both of them!',
      'wink|Cheers, {name}! To finding your ball, and it even being yours!',
      'happy|Cheers! To second chances! That’s how I got my dog!',
      'calm|Cheers, hon. To everybody who still says yes when you ask them to play.',
      'laugh|Cheers! To your short game! And your other short game, off the tee!',
      'shock|Cheers! Oh, careful, you’ve got more spin on that glass than on your wedge!'
    ],
    good: [
      'laugh|Look at you! I knew it. I had my fingers crossed and everything.',
      'happy|Ooh, that’s a good one! Go show that tenth tee who’s boss.',
      'wink|See? I gave you the lucky one.',
      'shock|That worked?! I mean, that worked! Of course it worked!',
      'happy|I’m going to hug you. No? Okay. I’m going to hug the register.',
      'laugh|My horoscope said somebody’d get lucky today! I did think it’d be me.'
    ],
    bad: [
      'shock|Oh no. Oh, honey. Maybe walk it off?',
      'think|That one had been sitting there a while. I should have said something.',
      'calm|Well, it builds character. You’re about to have so much character.',
      'happy|It’s only a few holes! You’ve ruined more than that with nothing in you at all!',
      'calm|Breathe, hon. In through the nose. Not near the tap, though.',
      'shock|Oh, your face! No, it’s a nice face. It’s just green.'
    ],
    bad_whiskey: [
      'shock|How many fingers am I holding up? I’m not. I’m holding a lemon.',
      'calm|The good news is, you’ll see two balls. Just hit the one that’s sad.',
      'think|You’re pointing at the restroom and calling it the tenth tee. That’s all right. Start there.'
    ],
    limit: [
      'calm|One of those per round, hon. House rule.',
      'wink|Ah-ah. One a round! I can’t have two of you on my conscience. Two of the thing. One of you.',
      'laugh|You already had yours! I admire how you thought I’d forget.'
    ],
    buy: [
      'happy|Well, aren’t you sweet! I’m telling everybody.',
      'wink|Big spender! That’s more than your skins winnings, hon.',
      'laugh|Buying friends! It’s so much quicker than the other way.',
      'shock|You’re paying? {name}! Did a doctor call?',
      'calm|That’s so kind. They’ll remember it right up until the next hole.'
    ],
    treat: [
      'laugh|Somebody likes you! Drink up before they change their mind.',
      'happy|On the house! Well. On their house.',
      'wink|Free drink! That’s further than my last date got.',
      'think|They must have seen your front nine. People are good, you know?'
    ],
    tv: [
      'happy|Oh, the Bears are winning! They’re always winning. Isn’t it nice to have one thing?',
      'think|Who’s the one lying on the ground? Is that the Green Bay quarterback again? Somebody get him a blanket.',
      'laugh|Sacked! He goes down more gracefully every time. He’s really growing.',
      'calm|I don’t know the rules, but when Debra yells, I clap.'
    ],
    chat: [
      'think|You know what I love about your swing? There’s just so much of it.',
      'calm|Somebody left a 7 iron in the restroom again. I don’t ask.',
      'happy|You look like somebody who’s about to par something.',
      'shock|You hit it WHERE? No, no, that’s impressive. In its way.',
      'wink|That wasn’t a bad shot. The hole was just in the wrong place.',
      'laugh|Is it a lost ball if you know exactly which pond it’s in?',
      'happy|I played last week! 131! And that was with three holes closed.',
      'think|My date brought his own ball retriever. To dinner. I think about him sometimes.',
      'calm|Mulligan ate a sleeve of balls once. He’s fine. He’s the only one here who’s passed a provisional.',
      'laugh|I asked the pro to fix my slice. He asked if I’d thought about gardening. I have tomatoes now!',
      'shock|A man proposed right on 18! She said she’d have to see him putt first.',
      'wink|You’ve got a five-o’clock swing, hon. Happy hour all over the place.',
      'think|I read that golf is ninety percent mental. So for you that’s good news and bad news.',
      'happy|I tell everybody you’ve got a beautiful tempo. It’s the rest of it that’s private.',
      'calm|My ex said I was too positive. I told him that was the nicest thing anybody ever said.',
      'laugh|I put glitter in my ball so I’d find it. Now I find it everywhere. I found some in the soup.',
      'think|You know, you’re better than your score. You’d almost have to be.',
      'wink|Debra likes you. She only rolled one eye.',
      'shock|You don’t count the ones in the water? Oh, hon. I’ve been doing this all wrong.',
      'calm|The geese on 5 know my name. That isn’t a joke. I owe them money.'
    ],
    poke: [
      'laugh|Hi! Still me!',
      'think|Did you need something, hon, or are you just lonely? Both are on the menu.',
      'calm|That tickles. Order something.',
      'wink|If you tapped your putts that soft, we’d be having a very different talk.'
    ],
    liar_bid: [
      'happy|And I mean that from the heart!',
      'think|That’s what my horoscope said.',
      'wink|Would I lie to you?',
      'calm|I believe in me.',
      'laugh|Ooh, that sounded big!'
    ],
    liar_call: [
      'calm|Hon, I love you. But no.',
      'shock|I’m so sorry, but I think you’re fibbing!',
      'think|My last date had that same face. He was married.',
      'wink|Show me, sweetie. It’s okay to be wrong.'
    ],
    liar_lost: [
      'laugh|I thought a six was a nine!',
      'calm|Well, I meant it when I said it.',
      'shock|They were right there a minute ago!',
      'happy|I’ve lied worse than that on a dating profile.'
    ],
    game_win: [
      'shock|I won?! I wasn’t even looking!',
      'happy|I won! You were so brave, {name}.',
      'wink|Don’t feel bad. I’ve been up since nine and you’ve been trying.',
      'laugh|Beat by a lady who throws like she’s shooing geese!',
      'calm|You lost beautifully, hon. You always do.'
    ],
    game_lose: [
      'happy|You won! I’m calling somebody!',
      'laugh|Good for you! Mulligan beats me too.',
      'wink|I let you. I didn’t. But let’s say I did.',
      'calm|You needed that more than I did, hon.'
    ],
    race_pay: [
      'calm|Poor thing isn’t even running.',
      'shock|Again?! I’m going to need a second job.',
      'wink|It’s for a good cause. It’s for somebody else.'
    ],
    race_won: [
      'laugh|My pony! I picked it for the color!',
      'happy|I’ve never met a winner before, and it’s me!',
      'wink|I whisper to them. Mostly about you.'
    ],
    race_lost: [
      'happy|Look at you, big spender. Drinks?',
      'laugh|Mine stopped for a snack. I respect it.',
      'calm|I loved him anyway, hon.'
    ],
    throw_good: [
      'shock|That went in?! On purpose?',
      'happy|Did you see that? Somebody write it down!',
      'laugh|I closed my eyes!'
    ],
    throw_bad: [
      'laugh|Sorry! Sorry. Is that lamp expensive?',
      'think|It felt so good when it left.',
      'calm|That’s just my warm-up. They all are.'
    ],
    pin_good: [
      'shock|That’s so close I could walk there in heels!',
      'happy|Look at you! Now do it outside.',
      'wink|The machine must be in love with you.'
    ],
    pin_bad: [
      'calm|It’s still on the property, hon. That’s something.',
      'think|Was that the one you wanted, or a different one?',
      'happy|So much room for improvement! I’m jealous.',
      'laugh|The ducks over there are clapping. Or laughing. It’s hard to tell with ducks.'
    ],
    solo_best: [
      'shock|You should put that on a résumé!',
      'happy|Your best ever! I’d call your mother if I had her number.',
      'laugh|All that talent, and you brought it here!'
    ],
    solo_miss: [
      'calm|Nobody saw. I saw. But nobody else.',
      'happy|You held it together right until you didn’t!',
      'think|That’s how my last three relationships went.',
      'wink|Shake it off, hon. Not near the glasses.'
    ],
    pull_none: [
      'calm|Nothing. But you opened it so nicely.',
      'happy|So close! Well, no. But you’re here!',
      'think|My horoscope said somebody wins today. Not you, then.',
      'laugh|That’s a loser! The ticket, hon.',
      'wink|The next one’s a winner. I say that every time.',
      'calm|Aw. Put it with the others.'
    ],
    pull_win: [
      'happy|A winner! Look at you, being a winner at something!',
      'laugh|You won! I’m going to ring the bell! We don’t have a bell!',
      'shock|Three of them! I thought those were a myth!'
    ],
    pull_big: [
      'shock|THE BIG ONE! {name}! Nobody breathe!',
      'laugh|I’ve worked here four years and never seen that! Hug me!'
    ],
    bet_win: [
      'happy|You knew! You’re a little psychic too!',
      'laugh|Look at all those peanuts! Share with Mulligan.',
      'wink|Smart. I bet on the one with the nice helmet.'
    ],
    bet_lose: [
      'calm|They’re just peanuts, hon. Literally.',
      'think|You had such a good feeling, too.',
      'shock|I thought for sure! I also don’t know the rules.'
    ],
    broke: [
      'calm|Oh, hon. Here, have some of mine. Don’t tell Debra.',
      'happy|Out of peanuts? I’ve got a whole drawer!',
      'think|You lost all of them? That’s almost a skill.'
    ],
    juke: [
      'shock|Don’t hurt it! It has feelings. It has mice.',
      'calm|I kicked it once and it played my prom song. I think about that.',
      'laugh|It hummed! That counts as music!',
      'think|The repairman came in 2003. We don’t talk about it.'
    ]
  },
  debra: {
    greet: [
      'grump|Spikes off the stool. I just wiped that.',
      'eyeroll|Oh good. Another golfer with a story.',
      'grump|{name}. I saw you park. That explained a lot.',
      'eyeroll|Well, well. The cat dragged in something the cat didn’t want either.',
      'think|You look familiar. Did I throw you out once, or marry you?',
      'chat|Sit. Order. If the word “almost” comes out of your mouth, you’re back outside.',
      'grump|We’re closed. We’re not, but I wanted to see your face.',
      'happy|{name}! I had five bucks on you being in the creek by now. Sit down, you cost me five bucks.',
      'eyeroll|Thirty years I’ve worked here. You people never get better. You just get louder pants.',
      'laugh|Ha! I heard that tee shot from in here. So did the cows.'
    ],
    turn: [
      'grump|Nine more? You’re going back out there? On purpose?',
      'eyeroll|Halfway done. So’s my patience.',
      'think|Gary used to fall apart on the back nine too. Both Garys.',
      'chat|You’ve got two minutes. The group behind you has been behind you since March.'
    ],
    turnGood: [
      'think|{front}? Turn out your pockets. I want to see the pencil.',
      'eyeroll|{front}. Great. Now I have to hear about it until I retire.',
      'laugh|{front}! Ha! I’ve seen this movie. The guy dies on 12.',
      'happy|{front}. Not bad, {name}. I’ll deny I said that.'
    ],
    turnOk: [
      'chat|{front}. The beige carpet of golf scores.',
      'eyeroll|{front}. Nobody ever got a plaque for that. Nobody got a talking-to, either.',
      'grump|{front}. I’ve had haircuts with more drama.'
    ],
    turnBad: [
      'laugh|{front}! Ha! My knee could do that, and I mean the bad one.',
      'grump|{front}. Did you lose a bet, or is this recreational?',
      'think|{front}. I bowl, you know. When I’m bad at it, at least I’m indoors.',
      'eyeroll|{front}. The course should be paying you for the aeration.'
    ],
    order: [
      'grump|Fine. But you carry that the way you putt and I’m not mopping.',
      'think|That should help your back nine. Nothing else has.',
      'eyeroll|Say please. Gary never said please. Gary lives in a storage unit.',
      'grump|It’ll be ready when it’s ready. You take four practice swings, you can wait.',
      'chat|You want it fast or you want it good? Trick question. You’re getting it from me.',
      'laugh|That’s your order? I’ve had husbands with more imagination. Not many.',
      'grump|Here. Don’t tip me in golf advice.',
      'eyeroll|I’ve been carrying these since you were losing balls at mini golf.',
      'think|Dale ordered that every day. Then one day he didn’t. I changed the locks that day.',
      'chat|There. And use a coaster. You’ve left enough divots today.'
    ],
    order_hot_dog: [
      'laugh|A Choker for a choker. I don’t even have to write this stuff.',
      'grump|One Choker. No refunds, no doctor, no crying.',
      'think|I’d ask what’s in it, but I work here and I sleep nights.',
      'eyeroll|That dog’s been in the heat longer than my second marriage.'
    ],
    order_beer: [
      'grump|Beer. There. It’s got a better head on its shoulders than you do.',
      'chat|One beer. It goes down easy. Unlike your last putt.',
      'eyeroll|Oh, a beer. Somebody alert the newspaper.',
      'happy|First thing you’ve drained all day.'
    ],
    order_whiskey: [
      'laugh|Whiskey! Ha! That’s how I ended up with Dale.',
      'think|I’ve watched a lot of men order that. I’ve watched a lot of carts get pulled out of that pond.',
      'grump|Whiskey. Fine. When you can’t find the tenth tee, it’s the one with the people laughing.',
      'chat|This’ll put hair on your chest and your ball in the corn.'
    ],
    order_soda: [
      'eyeroll|A soda. You want a bendy straw and a balloon with that?',
      'grump|Soda. So all of that out there was sober.',
      'think|Smart. Somebody has to drive the winners home.'
    ],
    order_burger: [
      'grump|Burger. You get it how it comes. It comes brown.',
      'eyeroll|The cook’s in a mood. So am I. Enjoy your burger.',
      'laugh|Look at that, {name} finally got something on a bun instead of in one.'
    ],
    order_pretzel: [
      'eyeroll|A pretzel. Bent in three places and full of salt. Hello, Mother.',
      'grump|One pretzel. It’s got fewer knots in it than your backswing.',
      'chat|Careful, it’s hard. Like everything after fifty. Well. Almost everything.'
    ],
    many: [
      'eyeroll|Another one? You know the cart has a weight limit.',
      'grump|You’ve had more rounds in here than out there.',
      'think|Keep going. My knee’s getting replaced by you, apparently.',
      'laugh|At this point just put your mouth under the tap and I’ll go sit down.'
    ],
    cheers: [
      'chat|Cheers. To your scorecard, may it rest in peace.',
      'grump|Cheers. To my ex-husbands. May they all play right behind you.',
      'laugh|Cheers! To the beverage cart girl who quit! She was right!',
      'happy|Cheers, {name}. You’re all right. Don’t let it get around.',
      'eyeroll|Cheers. Spill that and you’re wearing the mop.',
      'think|Cheers. To honesty. It’s what we’ll all have when you leave.'
    ],
    good: [
      'eyeroll|Great. Now you have no excuses.',
      'grump|Even a blind squirrel finds a fairway.',
      'think|Huh. The machine must be broken.',
      'laugh|Ha! Luck! That’s what I called it too, and then Gary moved in.',
      'chat|Don’t thank me. I was aiming for the other thing.'
    ],
    bad: [
      'laugh|Ha! Made my whole shift.',
      'happy|Restroom’s on 14. Good luck getting there.',
      'grump|Not in here. I said NOT in here.',
      'think|I’ve seen that color before. On a boat. Before the lawsuit.',
      'eyeroll|And the health inspector was just here. Well, he won’t be back either.',
      'chat|Walk it off. And walk it off downwind.'
    ],
    bad_whiskey: [
      'laugh|Ha! He’s gone! Somebody point him at the tenth and back away!',
      'think|I married that face. Twice.',
      'grump|If you start singing, I’m getting the hose.'
    ],
    limit: [
      'grump|You had yours. Live with it.',
      'eyeroll|One. Uno. It’s the number you never write on your card.',
      'chat|No. I said no to Gary and I can say it to you.'
    ],
    buy: [
      'think|You’re buying? Let me write down the date.',
      'grump|Generous. Now tip like it.',
      'laugh|Ha! Your wallet opened! I saw a moth!',
      'eyeroll|Trying to get them drunk so you can win? Smart. It won’t be enough.'
    ],
    treat: [
      'eyeroll|Say thank you. You were raised better than that. Probably.',
      'chat|Free one. They want something. Count your clubs.',
      'grump|Somebody paid for that. Drink it like it cost money.',
      'think|Nobody bought me a drink since the other Gary. And he used my card.'
    ],
    tv: [
      'happy|Da Bears. Now hush.',
      'laugh|Put him on his back again! That quarterback’s seen more ceiling than I have!',
      'grump|You root for Green Bay, you can drink in the parking lot.',
      'think|Dale was a Packers fan. That’s what the lawyer led with.',
      'chat|I’ve watched this game a hundred times and it gets better every time.'
    ],
    chat: [
      'eyeroll|I’ve seen better lies in a marriage.',
      'think|You ever think about bowling? It has gutters. You’d feel at home.',
      'happy|I like you. You make everybody else feel good about their game.',
      'grump|I’m not your therapist. She called, though. She’s raising her rates.',
      'think|Three husbands, all golfers. You know what they had in common? Short, crooked and blamed the wind.',
      'chat|I rolled a 212 Tuesday. In rental shoes. What’s your excuse?',
      'laugh|You know what we call your slice around here? Crop dusting.',
      'eyeroll|“It’s the clubs.” Sure it is. And it was Gary’s truck.',
      'grump|I’ve got one good knee, and it’s the one I’d use on you.',
      'think|They named a sandwich after the best golfer who ever drank here. They named the floor mat after you.',
      'chat|My doctor says I should avoid stress. So naturally I serve golfers.',
      'laugh|Your practice swing’s beautiful. You ought to bring it along sometime.',
      'eyeroll|You’ve got a swing like a man fighting a tent.',
      'happy|You want the secret to golf? Quit. Dale quit. Best thing he ever did for the game.',
      'grump|If your ball’s in the corn, it belongs to the farmer. If you’re in the corn, so do you.',
      'think|I’d say you’ve got nowhere to go but up, but I’ve seen you find down.',
      'chat|Rachel thinks you’re sweet. Rachel also thinks the geese can hear her.',
      'laugh|Somebody asked me to guess your handicap. I said all of it.',
      'eyeroll|Tell me about your round. No, wait. Tell the ice machine. It’s louder than I am.',
      'grump|I’ve wiped this counter for thirty years, and it’s still got more polish than your short game.'
    ],
    poke: [
      'grump|Poke me again and you’ll putt left-handed.',
      'eyeroll|What. What. WHAT.',
      'chat|I’m a bartender, not a doorbell.',
      'think|Gary used to do that. They never found Gary. I’m kidding. He’s in Peoria.'
    ],
    liar_bid: [
      'grump|Write it down.',
      'chat|I was married to three liars. I know how it’s done.',
      'eyeroll|Go on. Call me. See what happens.',
      'think|That’s the truth, or my name’s Gary.',
      'grump|You heard me.'
    ],
    liar_call: [
      'laugh|Ha! LIAR.',
      'grump|Show me. Now.',
      'eyeroll|Dale told better ones with lipstick on his collar.',
      'chat|I’ve heard your golf scores. I know what you sound like when you lie.'
    ],
    liar_lost: [
      'grump|These dice are crooked.',
      'eyeroll|Fine. Enjoy it. You don’t get many.',
      'think|Huh. You do have it in you.',
      'grump|That’s the lighting in here.'
    ],
    game_win: [
      'laugh|Ha! And I’ve got a bad knee!',
      'grump|That’s the game. Pay up, clean up, shut up.',
      'chat|I’d say good game, but I was here for it.',
      'eyeroll|I didn’t even put down the rag.',
      'think|Want a rematch? I’ve got a minute and you’ve got no pride.'
    ],
    game_lose: [
      'grump|Once. You got me once.',
      'eyeroll|Great. I’ll be hearing about this one till I’m dead.',
      'think|Beginner’s luck. What is it, year eighteen?',
      'happy|All right. That was good. Get out of my sight.'
    ],
    race_pay: [
      'grump|Paying for a horse that’s in the barn. Like my second marriage.',
      'eyeroll|These dice are on your side. I can smell it.',
      'chat|Put it on my tab. I run the tabs.'
    ],
    race_won: [
      'laugh|Ha! First thing that ever ran for me instead of from me.',
      'chat|Read the card and weep, {name}.',
      'think|I’d have shot that horse an hour ago. Shows what I know.'
    ],
    race_lost: [
      'grump|My horse is still parking.',
      'eyeroll|Enjoy it. It’s peanuts. It’s actually peanuts.',
      'happy|Fine. Somebody had to win and it’s never the good-looking one.'
    ],
    throw_good: [
      'laugh|Ha! That’s what Tuesdays are for.',
      'chat|Read it and weep.',
      'happy|Still got it. Never lost it. Hid it from Gary.'
    ],
    throw_bad: [
      'grump|Who moved the floor?',
      'eyeroll|Somebody breathed.',
      'grump|It’s the knee. Don’t look at me.'
    ],
    pin_good: [
      'think|Who swung that for you?',
      'eyeroll|Sure, in here. With no wind and a drink.',
      'happy|Not bad. Now try it with grass.'
    ],
    pin_bad: [
      'laugh|Ha! It’s a machine and you still found trouble!',
      'eyeroll|They ought to put out of bounds on that thing just for you.',
      'grump|That’s the same one you hit outside, only cheaper.',
      'chat|I’d yell fore, but there’s only three of us.'
    ],
    solo_best: [
      'think|So that’s what you’re good at. I’d wondered.',
      'eyeroll|Put it on your gravestone.',
      'happy|All right, that was something. Don’t make it weird.'
    ],
    solo_miss: [
      'laugh|Ha! There it is.',
      'grump|You’re cleaning that up.',
      'eyeroll|And the crowd goes back to its drinks.',
      'chat|Choked. We sell those.'
    ],
    pull_none: [
      'grump|Loser. And so’s the ticket.',
      'eyeroll|Nope.',
      'laugh|Ha! I could’ve told you that one was junk.',
      'chat|That money’s going toward my knee.',
      'think|That’s three husbands’ worth of bad luck on one ticket.',
      'grump|Pick it up. There’s a bin.'
    ],
    pull_win: [
      'eyeroll|Oh, look. A winner. Somebody had to.',
      'grump|Fine. Here. Don’t spend it all on me.',
      'think|Huh. I thought I’d pulled all the good ones.'
    ],
    pull_big: [
      'laugh|Ha! The big one! I had that box rigged and everything!',
      'grump|Two hundred and fifty?! That’s coming out of somebody’s tip jar. Yours.'
    ],
    bet_win: [
      'grump|Peanuts. Don’t quit your job.',
      'laugh|Ha! Put him on his back again!',
      'think|Even I didn’t see that, and I hate that team for a living.'
    ],
    bet_lose: [
      'laugh|Ha! Keep betting. I’m retiring on you.',
      'eyeroll|You bet like you club.',
      'grump|Bet on the Bears next time. Like a decent person.'
    ],
    broke: [
      'eyeroll|Broke at peanuts. Your mother must be thrilled. Here.',
      'grump|Take these. I swept them up anyway.',
      'laugh|Ha! You lost ALL of them? To a television?'
    ],
    juke: [
      'laugh|Ha! Harder! Pretend it’s Gary!',
      'grump|It was working till Dale fixed it.',
      'eyeroll|Kick it again. That’ll be the one.',
      'think|Best thing about that machine is the quiet.'
    ]
  }
};
// What they know about a player, by Player ID: said only to that player, about every second time they come in, stop at the turn or tap her for a chat. This file is
// public: only what the group would happily see in print. (First from the trip's own stories in course_descriptions.txt.)
window.BarLines.people = {
  P001: {   // Calvin
    rachel: [
      'happy|{name}! Is your mom using her condo? I only ask because history was made there.',
      'think|You’ve got a home course up north and one down south. Imagine being lost in two states.'
    ],
    debra: [
      'think|This whole mess started at your mother’s condo. I hope she kept the deposit.',
      'grump|Two home courses, {name}, and you still come here. They ask you to leave?'
    ]
  },
  P002: {   // JJ
    rachel: [
      'calm|{name}! How many clubs today? No, I mean how many are still in one piece?',
      'happy|I heard you broke a club once. I think it’s wonderful when a man lets his feelings out.'
    ],
    debra: [
      'laugh|{name}. Glasses are four dollars if you snap one. I know how you get.',
      'eyeroll|Here comes the Brown Jacket. Hang it by the mop, they’ll have things to talk about.'
    ]
  },
  P003: {   // Bigwig
    rachel: [
      'wink|{name}! It’s after nine a.m. and you’re still here! Is the policy okay?',
      'think|I have a cigar for you, {name}. No? Is it your tummy again, or is there news?'
    ],
    debra: [
      'laugh|{name}. Restroom’s on the left. I told the clubhouse at Chalet Hills I’d warn people.',
      'grump|Nine a.m. departure. I’ve had divorces with a looser schedule.'
    ]
  },
  P004: {   // Smokey
    rachel: [
      'calm|{name}, hon, let’s do our breathing. In for four. Out for the lip-out on six.',
      'happy|There’s that frown! I told Debra you two should start a choir.'
    ],
    debra: [
      'happy|{name}. Finally, somebody in a worse mood than me. Pull up a stool.',
      'chat|You’ve got steam coming out again. Step back from the smoke detector, {name}.'
    ]
  },
  P005: {   // Wilson
    rachel: [
      'laugh|{name}! Tell me about number seven again! I’ve only heard it forty times!',
      'happy|I walked Mulligan past your sign on seven. He saluted it. Sort of. It was one leg.'
    ],
    debra: [
      'eyeroll|{name}. If you say “seven,” I’m charging you double.',
      'grump|One hole in one and we get a sign. I’ve had three divorces and nobody’s put up a thing.'
    ]
  },
  P006: {   // Mustache
    rachel: [
      'shock|{name}! Here, take a napkin. Take the napkins. Is it the nose again? It’s the nose again.',
      'happy|Four Brown Jackets, {name}! And you need every sleeve.'
    ],
    debra: [
      'grump|{name}. That nose drips on my bar, you’re buying the bar.',
      'laugh|I’ve got four taps, and you’re still the fastest pour in here.'
    ]
  },
  P007: {   // Kevbo
    rachel: [
      'calm|{name}, hon, they painted the outhouse on fourteen. I asked them to put your name on it.',
      'think|I’m giving you the stool by the door, {name}. No reason. Just love.'
    ],
    debra: [
      'laugh|{name}! The outhouse on fourteen put in for a transfer.',
      'grump|You order the Choker, {name}, and I’m calling the county.'
    ]
  },
  P008: {   // Batman
    rachel: [
      'shock|{name}! How’s your head? The shank one. Do you still hear the ocean?',
      'wink|I left the big light on in the sky for you, {name}. It’s the parking lot. But still.'
    ],
    debra: [
      'laugh|{name}. Took a shank to the skull and kept playing. Nobody could tell the difference.',
      'eyeroll|A cave, a cape and a car, and you still can’t find the fairway.'
    ]
  }
};
