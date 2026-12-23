(function () {
  'use strict';

  var TOPICS = {
    "intro": {
      p: ["Nice to meet you.", "I'm twenty-five years old.", "I'm originally from the south.", "Right now, I'm learning English.", "What about you?"],
      d: ["Hi! I don't think we've met. I'm Anna.", "Hi, Anna. I'm Minh. Nice to meet you.", "Nice to meet you too. Where are you from?", "I'm from Vietnam. I live in Hanoi.", "Oh, great! What do you do?", "I work in an office. And you?", "I'm a nurse. Do you like your job?", "Yes, I do. The people are really nice."],
      q: ["What's your full name, and what do people call you?", "Where do you live now?", "What do you do every day?", "What languages do you speak?", "What do you like doing after work or school?", "What are three things people should know about you?"],
      s: ["You meet a new classmate on the first day of a course.", "You introduce yourself to a new neighbour in the lift."]
    },
    "family": {
      p: ["I'm the youngest in my family.", "My parents live with us.", "He's two years older than me.", "She looks like our mother.", "We're very close."],
      d: ["Do you have a big family?", "Not really. There are four of us.", "Who do you live with?", "I live with my parents and my brother.", "Is your brother older than you?", "No, he's younger. He's fifteen.", "What's he like?", "He's funny, but he's a bit lazy!"],
      q: ["How many people are there in your family?", "Who are you closest to?", "What does your mother or father do?", "Who do you look like?", "What do you usually do together?", "Who is the funniest person in your family?"],
      s: ["You show a friend a family photo and explain who everyone is.", "A friend is coming to your home and asks about your family first."]
    },
    "hometown": {
      p: ["It's in the north of the country.", "There's a big river in the town.", "The people are very friendly.", "It's quieter than the city.", "I go back twice a year."],
      d: ["Where did you grow up?", "I grew up in a small town by the sea.", "That sounds nice. What's it like?", "It's quiet, and the beach is beautiful.", "What is it famous for?", "It's famous for fresh seafood.", "How often do you go back?", "I go back every Tet holiday."],
      q: ["Where is your hometown?", "What can you see there?", "What food should visitors try?", "What did you do there as a child?", "How has it changed?", "Would you like to live there again? Why?"],
      s: ["A tourist asks you for advice about visiting your hometown.", "You compare your hometown with your teacher's hometown."]
    },
    "hobbies": {
      p: ["I'm really into cooking.", "I'm not very good at it, but it's fun.", "It helps me relax.", "I usually do it with my friends.", "I'd like to try painting."],
      d: ["What do you like doing in your free time?", "I like taking photos.", "Cool! What do you take photos of?", "Mostly food and old streets.", "How often do you do it?", "Every weekend, if the weather is good.", "Do you do it alone?", "Sometimes, but it's more fun with a friend."],
      q: ["What do you do when you have a free hour?", "When did you start your hobby?", "Do you do it alone or with friends?", "How much does it cost?", "What hobby did you have as a child?", "What new hobby would you like to try, and why?"],
      s: ["You invite a friend to try your hobby for the first time.", "You join a new club and answer questions about your interests."]
    },
    "routine": {
      p: ["My alarm goes off at six.", "First, I have a quick shower.", "I have lunch at around noon.", "I get home at about six.", "I'm usually in bed by eleven."],
      d: ["What time do you get up?", "I get up at half past six.", "What do you do first?", "First, I wash my face and make coffee.", "When do you start work?", "I start work at eight.", "What do you do in the evening?", "I cook dinner, and then I watch a film."],
      q: ["What time do you wake up on weekdays?", "What do you have for breakfast?", "How do you get to work or school?", "What is the busiest part of your day?", "What do you do after dinner?", "How is your Sunday different?"],
      s: ["Your doctor asks about your normal day.", "You and a new flatmate compare your daily routines."]
    },
    "weekend": {
      p: ["I didn't do much.", "I stayed in and relaxed.", "I met up with some friends.", "We had a great time.", "Do you have any plans for the weekend?"],
      d: ["How was your weekend?", "It was great, thanks. I went to the beach.", "Lucky you! Who did you go with?", "I went with my cousins.", "What did you do there?", "We swam and ate a lot of seafood.", "What are you going to do next weekend?", "I'm going to stay home and rest!"],
      q: ["What did you do last Saturday?", "Who did you spend time with?", "What was the best part?", "What did you eat?", "What are you going to do next weekend?", "What is your perfect weekend?"],
      s: ["A colleague asks about your weekend on Monday morning.", "You and a friend plan next Saturday together."]
    },
    "personality": {
      p: ["I'm the kind of person who plans everything.", "I'm shy at first, but then I open up.", "I get along with most people.", "I take after my dad.", "I'm trying to be more patient."],
      d: ["How would you describe yourself?", "I'd say I'm friendly but a little shy.", "Really? You don't seem shy to me.", "It takes me time to open up.", "What do your friends say about you?", "They say I'm reliable. I always keep my promises.", "Is there anything you'd like to change?", "Yes, I worry too much about small things."],
      q: ["What three words describe you best?", "Can you give an example of a time you were kind or brave?", "Are you more organised or more relaxed?", "Who in your family are you most like?", "What makes you impatient?", "How has your personality changed since you were a child?"],
      s: ["You describe yourself to a possible flatmate.", "You describe your best friend to someone who will meet them tomorrow."]
    },
    "childhood": {
      p: ["We used to play outside all day.", "I was afraid of the dark.", "My grandma always told us stories.", "I got into trouble because I …", "Those were the days."],
      d: ["What were you like as a kid?", "I was very noisy! I used to climb every tree.", "Did you ever fall?", "Yes, once I fell and broke my arm.", "Oh no! What happened next?", "My father carried me to the hospital.", "Were your parents angry?", "No, they were just worried about me."],
      q: ["Where did you use to play?", "What was your favourite toy or game?", "Who was your best friend?", "What were you afraid of?", "What is your funniest memory?", "How are children's lives different today?"],
      s: ["You meet an old friend from primary school.", "A child asks you what life was like when you were young."]
    },
    "dreams": {
      p: ["I've always wanted to …", "My dream is to open my own café.", "It won't be easy, but I'm ready to work hard.", "The first step is to save some money.", "In five years, I see myself …"],
      d: ["Do you have a big dream?", "Yes. I want to open a small coffee shop.", "That's exciting! Why a coffee shop?", "I love coffee, and I like talking to people.", "What do you need to do first?", "I need to save money and learn about business.", "When do you hope to start?", "I hope to open it in about three years."],
      q: ["What is one goal for this month?", "What do you want to achieve this year?", "Why is it important to you?", "What is the biggest difficulty?", "Who can help you?", "Where do you want to be in ten years?"],
      s: ["You tell a friend your plan and answer their doubts.", "A career adviser asks about your goals."]
    },
    "friends": {
      p: ["We met at university.", "We have a lot in common.", "I can tell her anything.", "We don't see each other often, but we keep in touch.", "He's always there for me."],
      d: ["Who's your best friend?", "Her name is Linh. We've been friends for ten years.", "Wow! How did you meet?", "We sat next to each other in class.", "What do you like about her?", "She's honest, and she makes me laugh.", "Do you ever argue?", "Sometimes, but we always make up quickly."],
      q: ["How long have you known your best friend?", "How did you meet?", "What do you usually do together?", "What makes a good friend?", "Have you ever argued with a friend? What happened?", "Is it harder to make friends as an adult?"],
      s: ["You introduce two of your friends to each other.", "An old friend is angry because you forgot their birthday."]
    },
    "home": {
      p: ["There are three rooms in my flat.", "The kitchen is quite small.", "My room gets a lot of light.", "There's a balcony with some plants.", "I share a room with my brother."],
      d: ["Do you live in a house or a flat?", "I live in a flat on the fifth floor.", "How many rooms are there?", "There are two bedrooms, a kitchen and a living room.", "What's your favourite room?", "The living room, because the sofa is very soft.", "What's in your bedroom?", "There's a bed, a desk and a lot of books!"],
      q: ["Do you live in a house or a flat?", "What is next to your bed?", "What can you see from your window?", "Which room do you like best? Why?", "What would you like to change?", "What does your dream home look like?"],
      s: ["You show a friend around your home on a video call.", "You call about a flat for rent and ask questions."]
    },
    "weather": {
      p: ["It's freezing this morning!", "It's a bit cloudy today.", "Don't forget your umbrella.", "The rainy season starts in May.", "I can't stand the heat."],
      d: ["Lovely day, isn't it?", "Yes, it's so sunny!", "Is it always this hot here?", "In summer, yes. In winter it's cooler.", "Does it rain a lot?", "It rains a lot in July and August.", "What weather do you like best?", "I like cool, dry days."],
      q: ["What's the weather like today?", "What was it like yesterday?", "What is the hottest month where you live?", "What do you do on rainy days?", "What clothes do you wear in winter?", "Does the weather change how you feel?"],
      s: ["You chat about the weather with a stranger at a bus stop.", "A friend is visiting next month and asks what clothes to bring."]
    },
    "transport": {
      p: ["I take the number nine bus.", "It's faster by train.", "I missed the bus this morning.", "Where should I get off?", "It's too far to walk."],
      d: ["How do you get to work?", "I usually go by bus.", "How long does it take?", "It takes about half an hour.", "Is the bus busy in the morning?", "Yes, it's always full. I often stand.", "Why don't you ride a motorbike?", "Because I can read on the bus!"],
      q: ["How do you get to work or school?", "How long does it take?", "How much does it cost?", "What do you do on the way?", "Is there a lot of traffic near you?", "What is the best way to get around your city?"],
      s: ["You ask a passenger which bus goes to the city centre.", "You are late and call to explain a problem with transport."]
    },
    "chores": {
      p: ["It's your turn to take out the rubbish.", "I do the laundry twice a week.", "I don't mind cooking.", "The house is a mess!", "Could you give me a hand with this?"],
      d: ["Who does the housework in your home?", "We share it. I cook, and my sister cleans.", "Which job do you hate most?", "Ironing! It's so boring.", "And which one don't you mind?", "I don't mind washing the dishes.", "How often do you clean the house?", "We do a big clean every Sunday morning."],
      q: ["Who does most of the housework in your home?", "Which chore do you hate?", "Which chore do you quite like?", "What chores did you do as a child?", "Should children be paid for housework?", "What machine helps you most at home?"],
      s: ["You and a flatmate make a fair plan for the chores.", "Your brother never helps, and you ask him politely to do more."]
    },
    "pets": {
      p: ["She's three years old.", "He loves sleeping on the sofa.", "I feed her twice a day.", "I take my dog for a walk every evening.", "I'm more of a cat person."],
      d: ["Do you have any pets?", "Yes, I have a small brown dog.", "How cute! What's his name?", "His name is Lucky.", "What does he like doing?", "He likes running and eating chicken.", "Who takes care of him?", "I do. I walk him every morning."],
      q: ["Do you have a pet, or did you have one?", "What does it look like?", "What does it eat?", "Who takes care of it?", "Are you a cat person or a dog person?", "What are the good and bad things about having a pet?"],
      s: ["You ask a friend to look after your pet for a week.", "You visit an animal shelter and choose a pet."]
    },
    "neighbors": {
      p: ["They've just moved in next door.", "It used to be much quieter here.", "Everything I need is within walking distance.", "We sometimes chat in the hallway.", "The people upstairs are quite noisy."],
      d: ["What's your neighbourhood like?", "It's lively. There's a market at the end of my street.", "Do you know your neighbours?", "Yes, the lady next door often brings us fruit.", "That's kind! Is there anything you don't like?", "It gets noisy at night. People sing karaoke!", "Have you ever talked to them about it?", "Once. They said sorry and turned it down."],
      q: ["What is there near your home?", "How well do you know your neighbours?", "What do you like most about your area?", "What would you change?", "How is it different from ten years ago?", "What makes a good neighbour?"],
      s: ["You ask a neighbour politely to turn down their music.", "A new neighbour asks you about shops and places nearby."]
    },
    "phone": {
      p: ["My battery is about to die.", "I check my phone as soon as I wake up.", "I follow a lot of cooking channels.", "I turned off my notifications.", "I try not to use it at dinner."],
      d: ["How much time do you spend on your phone?", "About five hours a day. It's too much!", "What do you use it for?", "Mostly messages and short videos.", "Which app couldn't you live without?", "Maps. I get lost very easily.", "Have you ever tried a day without your phone?", "Yes, once. I felt bored, then really relaxed."],
      q: ["How many hours a day do you use your phone?", "What is the first thing you check?", "Which app do you use most?", "What are the good things about social media?", "What are the bad things?", "At what age should children get a phone?"],
      s: ["You lost your phone and borrow a stranger's phone to call home.", "You ask a friend to stop looking at their phone at dinner."]
    },
    "sleep": {
      p: ["I didn't sleep well last night.", "I fell asleep on the sofa.", "I usually take a short nap after lunch.", "I had a strange dream.", "I can't get to sleep if it's noisy."],
      d: ["You look tired. Did you sleep well?", "Not really. I went to bed at two.", "Two o'clock! What were you doing?", "I was watching a series. I couldn't stop.", "Do you often stay up late?", "Yes, I'm a night owl.", "How do you wake up in the morning?", "I set three alarms and drink strong coffee!"],
      q: ["What time do you usually go to bed?", "How many hours do you need?", "What keeps you awake?", "Do you remember your dreams?", "What do you do to relax before bed?", "What advice would you give to someone who can't sleep?"],
      s: ["You tell a doctor about your sleep problems.", "You and your flatmate have very different sleeping times."]
    },
    "time": {
      p: ["I'm snowed under with work this week.", "Let me check my calendar.", "I need to set some priorities.", "I lost track of time.", "I work best early in the morning."],
      d: ["How do you stay organised?", "I write three important tasks on a note every morning.", "Only three?", "Yes, if I write ten, I never finish them.", "What do you do when something urgent comes up?", "I move the least important task to the next day.", "Do you ever put things off?", "All the time! So I start with the hardest task first."],
      q: ["How do you plan your week?", "When are you most productive?", "What wastes most of your time?", "What do you usually put off?", "How do you deal with two deadlines on one day?", "If you had two extra hours a day, what would you do?"],
      s: ["Your friend is always late and stressed, and you give advice.", "You explain to your boss that you can't finish everything this week."]
    },
    "fav-food": {
      p: ["My favourite dish is fried rice.", "It's delicious with chilli sauce.", "I could eat it every day!", "I'm allergic to nuts.", "I've never tried it."],
      d: ["What's your favourite food?", "I love noodle soup.", "What does it taste like?", "It's a bit salty and very fresh.", "Do you like spicy food?", "Yes, but not too spicy!", "What food don't you like?", "I don't like cheese. It smells strong."],
      q: ["What did you eat yesterday?", "What is your favourite dish?", "What does it taste like?", "What food do you hate?", "Do you prefer eating at home or eating out?", "What food from another country do you like?"],
      s: ["You and a friend choose a place for lunch.", "A friend is cooking for you and asks what you like and don't like."]
    },
    "vn-food": {
      p: ["It comes with a sweet and sour dipping sauce.", "Every region has its own version.", "You wrap it in rice paper.", "It's usually eaten for breakfast.", "Be careful, it's quite spicy!"],
      d: ["What Vietnamese dish should I try first?", "You should try bun cha. It's grilled pork with noodles.", "How do you eat it?", "You dip the noodles and pork into the sauce.", "Is it spicy?", "No, but you can add fresh chilli.", "When do people eat it?", "Usually for lunch. It's very popular in Hanoi."],
      q: ["Which dish would you give a first-time visitor?", "What is it made with?", "How do you eat it?", "How is food in the north and the south different?", "What do families eat at Tet?", "Can you cook any Vietnamese dishes?"],
      s: ["You take a foreign friend to a street food stall and help them order.", "A vegetarian visitor asks you what they can eat."]
    },
    "restaurant": {
      p: ["A table for two, please.", "What do you recommend?", "Does this have nuts in it?", "Could I have some more water, please?", "Can I pay by card?"],
      d: ["Good evening! Do you have a reservation?", "No, I don't. A table for two, please.", "Of course. Here's the menu. Are you ready to order?", "Yes. I'd like the chicken soup, please.", "And for your main course?", "What do you recommend?", "The grilled fish is very good tonight.", "Great, I'll have that."],
      q: ["What do you say when you arrive at a restaurant?", "How do you ask about a dish?", "How do you order politely?", "What do you say if you want more water?", "How do you ask for the bill?", "What do you like to eat when you go out?"],
      s: ["The waiter brings the wrong dish.", "You are allergic to seafood and must check every dish.", "The restaurant is full and you have to wait."]
    },
    "coffee": {
      p: ["I'll have a small black coffee.", "Can I have it with oat milk?", "Could I get that hot, please?", "What cakes do you have?", "How much is that altogether?"],
      d: ["Good morning! What can I get for you?", "Hi! Can I have an iced coffee, please?", "Sure. What size would you like?", "Medium, please.", "Would you like milk and sugar?", "Milk, but no sugar, please.", "Anything else?", "Yes, one piece of chocolate cake, please."],
      q: ["What do you usually drink at a café?", "How do you ask for less ice?", "How do you ask for takeaway?", "What do you say if you want something to eat too?", "How do you ask about the price?", "What do you say if your drink is wrong?"],
      s: ["They have run out of your favourite drink.", "You order for four friends who all want different things.", "The barista made your drink too sweet."]
    },
    "cooking": {
      p: ["Mix everything together in a bowl.", "Let it simmer for ten minutes.", "Add a pinch of sugar.", "Taste it before you serve it.", "It's my grandmother's recipe."],
      d: ["What are you making? It smells amazing!", "It's chicken curry. It's easy to make.", "What do you need for it?", "You need chicken, potatoes, onions and coconut milk.", "What do you do first?", "First, you fry the onions with the curry powder.", "And then?", "Then you add everything else and cook it for thirty minutes."],
      q: ["What can you cook well?", "Who taught you to cook?", "What ingredients do you need for your best dish?", "Can you explain the steps in order?", "What cooking disaster have you had?", "Why do some people never cook?"],
      s: ["You teach a friend to cook a dish over the phone.", "You are on a cooking show and explain each step."]
    },
    "groceries": {
      p: ["How much are these apples?", "Do you have any fresh milk?", "I'm looking for the eggs.", "Can I have a bag, please?", "Where do I pay?"],
      d: ["Hello! Can I help you?", "Yes, please. Where is the bread?", "It's next to the milk, over there.", "Thank you. Are these tomatoes fresh?", "Yes, they came in this morning.", "How much are they?", "They're two dollars a kilo.", "OK, I'll take one kilo."],
      q: ["What do you buy every week?", "Where do you usually shop?", "How do you ask where something is?", "How do you ask about the price?", "What do you say when you want a bag?", "What do you always forget to buy?"],
      s: ["The shop has no eggs, and you need something else for your cake.", "You pay, but the total is wrong.", "You help an old lady find things on her list."]
    },
    "delivery": {
      p: ["Can I get a large pepperoni pizza?", "Could you make that without onions?", "I'll pay cash on delivery.", "Please call me when you arrive.", "It's the blue house on the corner."],
      d: ["Hello, Pizza House. How can I help?", "Hi, I'd like to order a pizza for delivery.", "Sure. What would you like?", "One large chicken pizza with extra cheese, please.", "Anything to drink?", "Two bottles of cola, please.", "What's your address?", "It's 25 River Street, the third floor."],
      q: ["What do you say at the start of the call?", "How do you ask for a change to a dish?", "How do you give your address clearly?", "How do you ask how long it will take?", "How do you want to pay?", "What do you do if the food arrives cold?"],
      s: ["One hour has passed and the food still hasn't arrived.", "They delivered the wrong pizza.", "You have a discount code, but the staff can't find it."]
    },
    "healthy-eating": {
      p: ["I try to avoid processed food.", "I usually skip dessert.", "I've got a sweet tooth.", "It's all about balance.", "I feel much better since I changed my diet."],
      d: ["Do you think you eat healthily?", "Fairly well, but I eat out too often.", "What do you find hardest to give up?", "Definitely sugary milk tea.", "Have you tried cutting down slowly?", "Yes, I went from one a day to one a week.", "That's impressive! Do you feel any different?", "I've got more energy, and I sleep better too."],
      q: ["What does a healthy meal look like to you?", "What unhealthy food do you love?", "Have you ever changed the way you eat?", "Is healthy food more expensive where you live?", "Should schools stop selling junk food?", "What small change could you make this week?"],
      s: ["A friend wants to eat better, and you suggest simple changes.", "You are at a party where all the food is unhealthy."]
    },
    "dinner-host": {
      p: ["Come on in! Let me take your coat.", "Dinner will be ready in ten minutes.", "I hope you're hungry!", "Be careful, it's hot.", "Would you like to try the fish sauce?"],
      d: ["Hi! Thank you for inviting me. I brought some fruit.", "Oh, thank you! Come in and make yourself at home.", "It smells wonderful. What are you cooking?", "I'm making fried spring rolls and noodle soup.", "I've never had spring rolls before. How do I eat them?", "Wrap one in lettuce and dip it in the sauce.", "Mmm, this is delicious!", "I'm glad you like it. Please have some more!"],
      q: ["How do you welcome a guest?", "How do you offer a drink?", "How do you explain a dish?", "What do you say if the guest can't eat something?", "How do you offer more food?", "What do you say when the guest leaves?"],
      s: ["Your guest is vegetarian, and you didn't know.", "You burned the main dish.", "The guest wants to help you in the kitchen."]
    },
    "clothes": {
      p: ["I'm just looking, thanks.", "What size is this?", "Where are the fitting rooms?", "It doesn't fit me.", "I'll take the blue one."],
      d: ["Hi there! Can I help you?", "Yes, I'm looking for a jacket.", "What size are you?", "I'm a medium.", "How about this one? We have it in black and blue.", "I like the blue one. Can I try it on?", "Of course. The fitting room is over there.", "Thanks. It fits well! How much is it?"],
      q: ["How do you ask for a different size?", "How do you ask for a different colour?", "What do you say if it's too big?", "How do you ask about the price?", "What clothes do you wear to work or school?", "What was the last thing you bought?"],
      s: ["They only have your size in a colour you don't like.", "You want a gift for your mother, but you don't know her size.", "The price on the label and at the till are different."]
    },
    "market": {
      p: ["Can you give me a discount?", "How about two for ten dollars?", "I saw it cheaper over there.", "Is it handmade?", "That's my final offer."],
      d: ["Hello, my friend! Look at these beautiful bags!", "They're nice. How much is this one?", "For you, only twenty dollars.", "Twenty? That's too much. How about ten?", "Ten? No, no! It's handmade. Fifteen.", "If I buy two, can I have them for twenty-five?", "Hmm... twenty-eight for two.", "OK, it's a deal!"],
      q: ["How do you ask the price?", "What do you say if it's too expensive?", "What reasons can you give for a lower price?", "How do you walk away politely?", "Do people bargain in your country? Where?", "What is the best bargain you've ever got?"],
      s: ["The seller won't go lower, so you start to walk away.", "You notice a small hole in the item.", "Now you are the seller and your teacher is the tourist."]
    },
    "return": {
      p: ["It stopped working after two days.", "Can I get a refund?", "It's still in the box.", "I've lost the receipt.", "I'd rather have my money back."],
      d: ["Hello. How can I help you today?", "Hi. I bought these headphones on Monday, but one side doesn't work.", "I'm sorry about that. Do you have the receipt?", "Yes, here it is.", "Would you like a new pair or a refund?", "Could I exchange them for a new pair, please?", "Of course. Let me check if we have more.", "Thank you. If not, I'd like a refund."],
      q: ["What do you say first at the returns desk?", "How do you describe the problem?", "How do you ask for a refund?", "What do you say if you've lost the receipt?", "When was the last time you returned something?", "Do shops in your country take things back easily?"],
      s: ["You don't have the receipt, only a photo of it.", "The shop only offers store credit, but you want cash.", "The assistant thinks you broke it."]
    },
    "bank": {
      p: ["I'd like to transfer some money abroad.", "Is there a monthly fee?", "How long does it take to get a card?", "I've forgotten my PIN.", "Could you explain that charge to me?"],
      d: ["Good morning. What can I do for you?", "Good morning. I'd like to open a savings account.", "Certainly. Do you have any identification with you?", "Yes, here's my passport. What else do you need?", "Just proof of address and a small deposit.", "Is there a minimum amount I have to keep in the account?", "Yes, fifty dollars. Would you like a debit card as well?", "Yes, please. How long will it take to arrive?"],
      q: ["Why do people open more than one account?", "What questions should you ask before opening an account?", "How do you ask about fees?", "What would you do if you lost your card?", "Do you prefer cash or cards? Why?", "Is online banking safe, in your opinion?"],
      s: ["Your card was swallowed by the cash machine.", "There is a payment on your account you don't recognise.", "You want to send money to a relative abroad quickly."]
    },
    "post": {
      p: ["Which is cheaper, air mail or sea mail?", "It's fragile, so please be careful.", "Do I need to fill in a form?", "Could you weigh this for me?", "I'd like it to arrive before Friday."],
      d: ["Next, please! How can I help?", "Hi, I'd like to send this box to Canada.", "What's inside?", "It's a birthday present, a ceramic cup.", "OK, please fill in this form. Express or standard?", "How long does standard take?", "About two weeks. Express takes four days.", "Express, please. Her birthday is next week."],
      q: ["What do you say when you want to send something?", "How do you describe what's in the box?", "How do you ask about time and price?", "When did you last send or receive a parcel?", "What would you send to a friend abroad?", "Do people still write letters today?"],
      s: ["Your parcel is too heavy, and you must take something out.", "A parcel you sent last month never arrived.", "You don't know the postcode."]
    },
    "hair": {
      p: ["I'd like to dye it brown.", "Just wash and blow-dry, please.", "I want to keep the length.", "Something like this photo, please.", "That looks great, thank you!"],
      d: ["Hi, take a seat! What are we doing today?", "Just a trim, please. It's getting too long.", "How much would you like me to take off?", "About two centimetres.", "And the fringe?", "A little shorter, but not above my eyebrows.", "So, any plans for the weekend?", "Yes, I'm going to my cousin's wedding!"],
      q: ["How often do you get your hair cut?", "How do you describe the style you want?", "What do you say if it's too long at the back?", "What do you usually talk about with a hairdresser?", "Have you ever had a terrible haircut?", "Would you like to change your hair colour?"],
      s: ["The hairdresser cut it much shorter than you wanted.", "You want a completely new look and ask for ideas.", "You are in a hurry and have only twenty minutes."]
    },
    "complaint": {
      p: ["I've been waiting for over an hour.", "This is simply not good enough.", "Could I speak to the manager, please?", "I expected better service.", "What are you going to do about it?"],
      d: ["Good evening. I'm the manager. I understand there's a problem?", "Yes. We booked a quiet room, but ours is right above the bar.", "I'm very sorry to hear that. When did you book?", "Three weeks ago, and I asked for it in writing.", "I do apologise. Unfortunately, we're almost full tonight.", "I appreciate that, but we haven't slept at all.", "Let me see. I could move you to a larger room at no extra cost.", "That would be great. Thank you for sorting it out."],
      q: ["When did you last have bad service?", "How do you complain firmly but politely?", "What is the difference between \"I want\" and \"I'd appreciate it if\"?", "Do people in your country complain directly?", "What should a good manager do first?", "Would you write a bad review online?"],
      s: ["The manager refuses to give you a refund.", "The waiter was rude to you all evening.", "You receive a bill for things you didn't order."]
    },
    "online-shop": {
      p: ["I added it to my basket.", "Delivery is free over thirty dollars.", "It was out of stock.", "I had to send it back.", "I got it for half price."],
      d: ["Nice shoes! Where did you get them?", "I bought them online last week.", "Do they fit well?", "Yes, but the first pair was too small, so I sent it back.", "Was it easy to return them?", "Quite easy. A driver came to pick them up.", "Do you always shop online?", "For clothes, yes. For food, I prefer the market."],
      q: ["What was the last thing you bought online?", "How do you choose a seller?", "What has gone wrong with an order?", "What would you never buy online?", "Do you spend more when you shop online?", "Will normal shops disappear one day?"],
      s: ["You call a shop because your parcel never came.", "You help your grandmother buy something online for the first time."]
    },
    "phone-plan": {
      p: ["How much data do I get per month?", "Can I keep my old number?", "What happens if I go over my limit?", "I'd rather pay monthly.", "Is there a discount for students?"],
      d: ["Hi there! Are you looking for a new phone or just a plan?", "Just a plan. I've recently moved here.", "How much data do you usually use?", "Quite a lot. I make video calls to my family every day.", "Then I'd suggest the unlimited plan. It's thirty dollars a month.", "Is there a contract, or can I cancel at any time?", "You can cancel whenever you like, with thirty days' notice.", "That sounds good. Does it include international calls?"],
      q: ["What do you need most: data, calls or messages?", "What should you ask before signing a contract?", "How do you say a plan is too expensive?", "Have you ever had a problem with your internet?", "How would you explain a slow connection?", "Could you live without the internet for a week?"],
      s: ["You were charged for calls you never made.", "The internet at home has been down for two days.", "The assistant is trying to sell you a phone you don't need."]
    },
    "airport": {
      p: ["Here's my passport.", "Can I take this on the plane?", "Is the flight on time?", "Could I sit near the front?", "My bag is a little too heavy."],
      d: ["Good morning. Where are you flying to today?", "I'm flying to Bangkok. Here's my passport.", "Thank you. Do you have any bags to check in?", "Just one suitcase.", "Did you pack it yourself?", "Yes, I did. Could I have an aisle seat, please?", "Sure. Here's your boarding pass. Boarding starts at ten.", "Thanks. Which gate is it?"],
      q: ["What do you show at check-in?", "How do you ask for a seat?", "What can't you take on a plane?", "What do you do if your bag is too heavy?", "How do you feel about flying?", "What do you do while you wait at the airport?"],
      s: ["Your suitcase is five kilos too heavy.", "Your flight is delayed by four hours.", "You and your friend have seats far apart."]
    },
    "immigration": {
      p: ["This is my first visit.", "I'm travelling with my family.", "Here's my return ticket.", "I work as an engineer.", "Sorry, could you repeat that, please?"],
      d: ["Good afternoon. Passport, please.", "Good afternoon. Here you are.", "What is the purpose of your visit?", "I'm here on holiday.", "How long are you planning to stay?", "For ten days. I leave on the fifteenth.", "Where will you be staying?", "At a hotel in the city centre. Here's my booking."],
      q: ["What is the purpose of your trip?", "How long will you stay?", "Where will you stay?", "Who are you travelling with?", "What do you do for a living?", "How do you ask someone to repeat a question?"],
      s: ["The officer asks how you will pay for your trip.", "You are visiting a friend and must explain who they are.", "You filled in the form incorrectly."]
    },
    "hotel": {
      p: ["I'd like to check in, please.", "Is breakfast included?", "What's the Wi-Fi password?", "Could I have an extra towel?", "What time is check-out?"],
      d: ["Good evening! Welcome to the Garden Hotel.", "Good evening. I have a reservation.", "What name is it under?", "It's under Tran.", "Here it is. A double room for two nights?", "Yes, that's right. What time is breakfast?", "From seven to ten. Your room is on the third floor.", "Thank you. Is there a lift?"],
      q: ["What do you say when you arrive?", "How do you spell your name?", "How do you ask about breakfast?", "What do you ask for if you need more towels?", "What do you say if something doesn't work?", "What makes a good hotel?"],
      s: ["The hotel can't find your booking.", "The shower has no hot water.", "You want to leave your bags after check-out."]
    },
    "directions": {
      p: ["I think I'm lost.", "Is there a bank near here?", "It's on your right.", "How long does it take on foot?", "Can you show me on the map?"],
      d: ["You look lost. Can I help you?", "Yes, please. How do I get to the train station?", "Go straight ahead and turn right at the bank.", "Turn right at the bank. And then?", "Then walk for two minutes. It's on your left.", "Is it far?", "No, about five minutes on foot.", "Thank you so much!"],
      q: ["How do you stop someone politely?", "How do you ask the way?", "How do you say left, right and straight ahead?", "How do you check that you understood?", "How do you get from your home to the nearest shop?", "What do you do when you get lost?"],
      s: ["The person speaks too fast, and you ask them to slow down.", "The street is closed, and you need another way.", "Now a tourist asks you for directions in your town."]
    },
    "taxi": {
      p: ["I'm in a bit of a hurry.", "Can you open the boot, please?", "Please turn left here.", "Can you wait for five minutes?", "Keep the change."],
      d: ["Hello! Where to?", "The Star Hotel, please.", "No problem. Is this your first time here?", "Yes, it is. How long will it take?", "About twenty minutes. There's some traffic.", "OK. Can I pay by card?", "Sure. What are you doing in the city?", "I'm on holiday. What should I see?"],
      q: ["How do you tell the driver where to go?", "How do you ask about the price?", "How do you ask about the time?", "What do you say if you're late?", "What do you talk about with taxi drivers?", "Do you prefer taxis or buses?"],
      s: ["The driver is going the wrong way.", "You left your phone in the taxi and call the company.", "You only have a large note, and the driver has no change."]
    },
    "trip-story": {
      p: ["We got completely lost, but it was fun.", "The view was breathtaking.", "It took us six hours to get there.", "The locals were so welcoming.", "I'd go back in a heartbeat."],
      d: ["Where did you go on your last holiday?", "I went to Sapa with two friends.", "How did you get there?", "We took a night bus. I didn't sleep at all!", "What was the best thing about it?", "The mountains. The view was amazing.", "Did anything go wrong?", "Yes, it rained, and we got lost for an hour!"],
      q: ["Where did you go, and when?", "Who did you go with?", "How did you get there?", "What did you eat?", "What went wrong?", "What would you do differently next time?"],
      s: ["You show holiday photos to a friend and tell the story behind them.", "A friend wants to go to the same place and asks for tips."]
    },
    "trip-plan": {
      p: ["Why don't we book the hotel first?", "I'd rather go by train.", "What's our budget?", "Let's leave early to avoid the traffic.", "I'll look up the bus times."],
      d: ["Shall we go somewhere next month?", "Good idea! How about the beach?", "I went there last year. What about the mountains?", "OK, that sounds good. When shall we go?", "Let's go on the first weekend.", "Great. How should we get there?", "By bus? It's cheaper than flying.", "Perfect. I'll book the tickets, and you find a hotel."],
      q: ["Where would you like to go next?", "How long would you stay?", "How would you travel?", "What would you pack?", "How much would it cost?", "Do you like planning everything, or do you prefer surprises?"],
      s: ["Your friend wants luxury, but you have a small budget.", "It is going to rain all weekend, so you change the plan."]
    },
    "show-vn": {
      p: ["Mind the traffic when you cross the street!", "It was built more than a thousand years ago.", "We should take our shoes off here.", "Let me teach you how to say hello.", "You haven't really been here until you've tried this."],
      d: ["Wow, this area is so busy! What's its story?", "It's called the Old Quarter. Each street used to sell one kind of product.", "Really? Like what?", "This one was for silk, and that one was for silver.", "How do people cross the road here?", "Walk slowly and don't stop. The motorbikes will go around you.", "That's scary! What should we do next?", "Let's have an egg coffee. It tastes much better than it sounds."],
      q: ["Which three places would you show a visitor?", "What should visitors know about local customs?", "What story or legend can you tell?", "What surprises foreigners most?", "What tourist traps should they avoid?", "How would you describe your city in three sentences?"],
      s: ["The tourist is exhausted by the heat and wants to change the plan.", "The tourist does something that seems rude in a temple.", "It starts pouring with rain in the middle of the tour."]
    },
    "lost-bag": {
      p: ["Here's my baggage tag.", "It has my name and phone number on it.", "All my work clothes are in there.", "Could you deliver it to my hotel?", "Will I be compensated?"],
      d: ["Hello. How can I help you?", "My suitcase hasn't come out. I've been waiting for an hour.", "I'm sorry. May I see your baggage tag?", "Sure. I flew from Paris with a stop in Dubai.", "Could you describe the bag?", "It's a medium-sized blue suitcase with a white sticker on the side.", "It seems it missed the connection. It should arrive tomorrow.", "What am I supposed to do tonight? I've got a meeting in the morning."],
      q: ["What details do you need to describe a bag?", "What do you always pack in your hand luggage?", "What would you need most if your bag was lost?", "How do you ask about compensation?", "How do you show that something is urgent?", "Have you ever lost something important?"],
      s: ["Your medicine is inside the suitcase.", "The bag arrives, but it is broken.", "Someone took your bag by mistake and left theirs."]
    },
    "tour": {
      p: ["Is lunch included in the price?", "How many people are in the group?", "What should I bring?", "Is there an English-speaking guide?", "Can I cancel if it rains?"],
      d: ["Hi! Are you interested in a tour?", "Yes, I'd like to visit the islands.", "We have a one-day boat trip. It's forty dollars.", "What does the price include?", "Lunch, snorkelling and the hotel pick-up.", "What time does it start?", "We pick you up at eight, and you're back by five.", "Great. Can I book for two people for tomorrow?"],
      q: ["What kind of tours do you like?", "What do you ask before you book?", "What do you bring on a boat trip?", "How do you ask for a better price?", "Do you prefer a tour or travelling alone?", "What is the best tour in your area?"],
      s: ["The tour is full tomorrow.", "You are afraid of deep water.", "You want to cancel and get your money back."]
    },
    "doctor": {
      p: ["I've got a runny nose and a cough.", "I feel dizzy when I stand up.", "It started two days ago.", "Do I need to stay at home?", "Thank you, doctor. I feel better already."],
      d: ["Good morning. What seems to be the problem?", "I've got a bad cough, and I feel tired.", "How long have you had it?", "Since Monday.", "Do you have a fever?", "I think so. I felt very hot last night.", "Let me have a look. Take a deep breath, please.", "OK. Is it serious, doctor?"],
      q: ["How do you describe where it hurts?", "How do you say when it started?", "How do you ask about medicine?", "What questions does a doctor usually ask?", "How do you ask if you can go to work?", "What do you do when you have a cold?"],
      s: ["You don't understand a word the doctor used.", "You explain a problem for your child or parent.", "You need a letter for your boss."]
    },
    "pharmacy": {
      p: ["I've got a bad cold.", "How many should I take a day?", "Is there anything I should avoid?", "I'd like some plasters, please.", "Do I need a prescription for this?"],
      d: ["Hello. Can I help you?", "Yes, I have a headache and a runny nose.", "How long have you felt like this?", "Since yesterday morning.", "Are you taking any other medicine?", "No, I'm not.", "Do you have any allergies?", "No. What do you recommend?"],
      q: ["How do you describe how you feel?", "How do you ask how to take a medicine?", "Why does the pharmacist ask about allergies?", "How do you ask about the price?", "What do you keep in your medicine box at home?", "When should you see a doctor instead?"],
      s: ["You need something for a friend who can't come.", "You have a prescription but can't read it.", "The shop is about to close."]
    },
    "exercise": {
      p: ["I walk ten thousand steps a day.", "I don't have time to exercise.", "My legs are really sore.", "Swimming is good for your back.", "Let's go for a run tomorrow."],
      d: ["Do you do any exercise?", "Yes, I go swimming twice a week.", "Where do you swim?", "At a pool near my house.", "Do you go alone?", "No, I go with my sister.", "Is it hard?", "It was hard at first. Now it's easy!"],
      q: ["What exercise do you do?", "How often do you do it?", "Do you like exercising in the morning or in the evening?", "What sport is too hard for you?", "How do you feel after exercise?", "What can busy people do to stay fit?"],
      s: ["You ask a friend to go running with you.", "A friend always says \"I'm too tired\", and you give ideas."]
    },
    "gym": {
      p: ["I'd like to try it for a week first.", "What are your opening hours?", "Are there any yoga classes?", "Can I freeze my membership?", "I've never been to a gym before."],
      d: ["Hi, welcome! Is this your first time here?", "Yes, I'm thinking about joining.", "Great! What are your goals?", "I'd like to get fit and lose a little weight.", "We have classes and personal trainers.", "How much is it per month?", "Thirty dollars, or three hundred for a year.", "Can I try one class before I decide?"],
      q: ["Why do people join a gym?", "What do you ask before you join?", "What do you do if it's too expensive?", "Which class would you like to try?", "Do you prefer the gym or exercising outside?", "Why do so many people stop going?"],
      s: ["You want to cancel, but there is a contract.", "You are new and don't know how to use a machine.", "The gym is much too crowded in the evening."]
    },
    "stress": {
      p: ["I need to take my mind off things.", "I had a lot on my plate last month.", "Talking to someone really helps.", "I've learned to say no.", "I feel much calmer now."],
      d: ["You seem a bit stressed. Is everything OK?", "Work has been crazy lately. I've got three deadlines this week.", "That sounds exhausting. How are you coping?", "I go for a walk after dinner and leave my phone at home.", "Does it help?", "Yes, it clears my head. But I still wake up at night.", "Have you talked to your boss about it?", "Not yet, but I think I should."],
      q: ["What stresses you out most?", "How do you know when you're stressed?", "What helps you calm down?", "Is a little stress useful?", "How can companies reduce stress at work?", "What would your perfect relaxing day look like?"],
      s: ["A friend is close to burning out, and you listen and advise.", "You ask your manager to move a deadline."]
    },
    "dentist": {
      p: ["It hurts when I drink something cold.", "How long will it take?", "I haven't had a check-up for ages.", "Could you give me a moment, please?", "When should I come back?"],
      d: ["Hello, come in. What brings you here today?", "I've had a toothache for about a week.", "Which side is it on?", "The left side, at the back. It's worse when I eat something sweet.", "OK, let's have a look. Open wide, please.", "Sorry, I'm a bit nervous. Is it going to hurt?", "You may feel a little pressure. Raise your hand if you need a break.", "All right. Thank you for being so patient."],
      q: ["Are you afraid of the dentist? Why?", "How do you describe a toothache?", "What questions should you ask before treatment?", "How do you book, change or cancel an appointment?", "How often should people have a check-up?", "How would you calm a nervous child at the dentist's?"],
      s: ["You need an appointment today, but they are full.", "The treatment costs more than you expected.", "You don't understand what the dentist wants to do."]
    },
    "emergency": {
      p: ["There's been a small accident.", "He's awake, and he's talking.", "Please hurry!", "Should I move him?", "I'll stay here until someone comes."],
      d: ["Emergency services. Which service do you need?", "An ambulance, please. A cyclist has fallen off his bike.", "Is he awake?", "Yes, he's talking, but he says his arm hurts.", "Where are you exactly?", "On Green Street, in front of the library.", "OK, help is on the way. Please don't move him.", "All right. I'll stay with him and keep him calm."],
      q: ["What is the emergency number in your country?", "What information do they need first?", "How do you describe a place if you don't know the address?", "How do you stay calm on the phone?", "Have you ever helped a stranger?", "Should everyone learn first aid?"],
      s: ["You don't know the name of the street.", "The line is bad, and you have to repeat everything clearly.", "You call a hotel reception because a guest feels unwell."]
    },
    "habits": {
      p: ["I've given up drinking soda.", "I keep a bottle of water on my desk.", "It took me a month to get used to it.", "I fell back into my old habits.", "I feel healthier already."],
      d: ["Have you changed any habits this year?", "Yes, I've started walking to work.", "That's great! Was it difficult?", "The first week was hard, but now I enjoy it.", "What bad habit would you like to break?", "I eat snacks late at night.", "What could you do instead?", "Maybe I could drink some tea and go to bed earlier."],
      q: ["What healthy habit do you have?", "What bad habit do you want to stop?", "How long does it take to build a habit?", "What helps you keep going?", "Who has the healthiest lifestyle you know?", "What is one small change you can start tomorrow?"],
      s: ["You and a friend start a thirty-day challenge together.", "You give advice to someone who wants to stop staying up late."]
    },
    "my-job": {
      p: ["I start work at eight thirty.", "I work from Monday to Friday.", "I have a very kind boss.", "My job is busy but interesting.", "I'm looking for a new job."],
      d: ["What do you do?", "I'm a sales assistant in a shoe shop.", "Do you like it?", "Yes, I like meeting people.", "What do you do every day?", "I help customers and check the stock.", "What's difficult about it?", "I stand all day, so my feet hurt!"],
      q: ["What do you do?", "Where do you work or study?", "What time do you start and finish?", "Who do you work with?", "What do you like about it?", "What is your dream job?"],
      s: ["You tell a new friend about your job at a party.", "A student asks you about your job for a school project."]
    },
    "interview": {
      p: ["I work well under pressure.", "I'm a quick learner.", "I left my last job because I wanted a new challenge.", "I'd describe myself as a team player.", "Could you tell me more about the team?"],
      d: ["Thanks for coming in. Could you tell me a little about yourself?", "Of course. I've worked in customer service for four years, and I now lead a small team.", "What made you apply for this position?", "I've followed your company for a while, and I'd like to work on bigger projects.", "Can you describe a difficult situation you handled?", "Last year we lost a big order. I called the customer, apologised and found a solution within a day.", "What would you say is your biggest weakness?", "I used to take on too much. Now I plan my week and ask for help earlier."],
      q: ["How would you introduce yourself in one minute?", "Why do you want this job?", "What are your two main strengths, with examples?", "What weakness can you talk about honestly?", "Where do you see yourself in five years?", "What questions would you ask the interviewer?"],
      s: ["The interviewer asks why there is a gap in your CV.", "You are asked about your salary expectations.", "The interviewer is unfriendly and gives very short replies."]
    },
    "meeting": {
      p: ["Shall we get started?", "We're running a bit behind schedule.", "Could you clarify what you mean?", "Let's come back to that later.", "Who's going to take care of this?"],
      d: ["OK, everyone's here. Let's start with the project. Where are we?", "We've finished the design, but testing is a week behind.", "What's causing the delay?", "Two people have been off sick, and we're waiting for the client's feedback.", "What do you suggest?", "I think we should ask for an extra week rather than rush it.", "The client won't be happy about that.", "I see your point, but a delay is better than a product that doesn't work."],
      q: ["How do you give a quick update?", "How do you interrupt politely?", "How do you disagree without being rude?", "What makes a meeting useful?", "What makes a meeting a waste of time?", "Do you usually speak up or stay quiet? Why?"],
      s: ["A colleague keeps interrupting you.", "You need to say that you made a mistake.", "The leader gives you more work, but you are already too busy."]
    },
    "biz-call": {
      p: ["Could you put me through to the sales team?", "Can I leave a message?", "Could you spell that for me, please?", "I'll send you an email to confirm.", "Sorry, the line is very bad."],
      d: ["Good afternoon, Bright Solutions. How may I help you?", "Good afternoon. This is Mai from Green Foods. Could I speak to Mr Harris, please?", "I'm afraid he's in a meeting at the moment.", "Do you know when he'll be free?", "He should be available after three. Would you like to leave a message?", "Yes, please. Could you ask him to call me about the new contract?", "Certainly. Could I take your number?", "Of course. It's 0912 345 678."],
      q: ["How do you introduce yourself on the phone?", "How do you explain why you are calling?", "How do you leave a clear message?", "What do you say if you can't hear well?", "Why is speaking on the phone harder than face to face?", "Do you prefer calling or emailing? Why?"],
      s: ["The receptionist can't find the person's name.", "You have to change the time of an important meeting.", "You called the wrong company."]
    },
    "office-talk": {
      p: ["Do you want to grab a coffee?", "I can't believe it's only Tuesday.", "How's your project going?", "Have you tried the new place downstairs?", "I'd better get back to work."],
      d: ["Morning! Do you want some coffee?", "Yes, please! I really need it.", "Long night?", "Yes, my neighbour had a party.", "Oh no! Are you busy today?", "I have two meetings and a report to finish.", "Do you want to get lunch together later?", "Sure! Let's go at twelve."],
      q: ["What do you talk about with colleagues?", "What topics are not good for the office?", "How do you start a chat with a new person?", "How do you end a chat politely?", "Do you eat lunch with colleagues?", "Is it good to be friends with people at work?"],
      s: ["It is your first day, and you don't know anyone.", "A colleague talks too much, and you need to work.", "You and a colleague wait for a very slow lift."]
    },
    "presentation": {
      p: ["I've divided my talk into three parts.", "As you can see from this chart, …", "Let me give you an example.", "To sum up, …", "I'd be happy to take any questions."],
      d: ["Whenever you're ready, the floor is yours.", "Thank you. Good morning, everyone. Today I'd like to show you how we can cut delivery times by half.", "That's a bold claim. How?", "Let me walk you through three simple changes, starting with our warehouse.", "Sorry, could you go back to that last figure?", "Certainly. This shows that forty per cent of our delays happen before the van even leaves.", "What would it cost to fix?", "That's a great question, and it brings me nicely to my next point."],
      q: ["How do you open a talk so that people listen?", "How do you move from one point to the next?", "What do you do if you forget your words?", "How do you answer a question you don't know the answer to?", "What makes slides boring?", "What is the best talk you've ever heard?"],
      s: ["Someone in the audience disagrees with your main point.", "The projector stops working, and you must continue without slides.", "You have ten minutes prepared but only three minutes left."]
    },
    "negotiation": {
      p: ["What did you have in mind?", "We'd be willing to sign today if …", "I'm afraid that's as low as we can go.", "Could you be a little more flexible on delivery?", "That sounds reasonable to me."],
      d: ["So, for fifty desks, our price is two hundred dollars each.", "That's higher than we expected. We were thinking of around one hundred and fifty.", "I'm afraid we couldn't go that low.", "What if we ordered eighty desks instead of fifty?", "In that case, we could offer one hundred and eighty.", "If you include free delivery, we could agree to one hundred and seventy-five.", "Free delivery is difficult, but I could meet you halfway on the cost.", "All right. Let's put that in writing."],
      q: ["What should you prepare before a negotiation?", "How do you say no without closing the door?", "What can you offer besides money?", "When should you walk away?", "Are you a good negotiator? Give an example.", "How is negotiating different in other cultures?"],
      s: ["The other side says a competitor is much cheaper.", "You need the goods a month earlier than planned.", "They suddenly change a condition you already agreed on."]
    },
    "raise": {
      p: ["I've taken on several new responsibilities.", "I've consistently met my targets.", "I've done some research on similar roles.", "Would you be open to reviewing it in three months?", "I really enjoy working here, and I'd like to grow."],
      d: ["You wanted to talk to me about something?", "Yes, thank you for making the time. I'd like to discuss my salary.", "OK. What did you have in mind?", "Over the past year, I've trained three new people and brought in two major clients.", "You have done very well. But the budget is tight this year.", "I understand. Would it be possible to agree on a smaller increase now and review it in June?", "That might work. What figure were you thinking of?", "Based on similar roles, I believe eight per cent would be fair."],
      q: ["What evidence would you use to ask for a raise?", "When is the best time to ask?", "What should you never say?", "What else could you ask for besides money?", "How would you react if the answer is no?", "Is it normal to talk about pay in your country?"],
      s: ["Your manager says everyone gets the same increase.", "You have another job offer with a higher salary.", "Your manager offers a better job title but no money."]
    },
    "angry-customer": {
      p: ["I'm terribly sorry for the inconvenience.", "Could you tell me exactly what happened?", "I'll look into this right away.", "Here's what I can offer you.", "Thank you for being so patient."],
      d: ["I'm really angry. My lamp arrived completely broken!", "I'm so sorry about that. I completely understand your frustration.", "I waited three weeks for it!", "That's far too long. Could you give me your order number?", "It's 4582. And I need it for a party on Saturday.", "Thank you. I can send a new one today, and it'll arrive by Thursday.", "And what if it's broken again?", "Then we'll refund you in full. I'll also call you on Friday to check."],
      q: ["What should you say first to an angry customer?", "How do you stay calm when someone shouts?", "How do you say no kindly?", "What can you offer when you can't solve the problem?", "Is the customer always right?", "Tell me about a time someone was angry with you."],
      s: ["The customer demands something your company doesn't allow.", "The customer shouts and wants the manager.", "The mistake was actually the customer's own fault."]
    },
    "remote": {
      p: ["I miss chatting with my colleagues.", "My kitchen table is my office.", "You need a lot of self-discipline.", "We have a quick video call every morning.", "I'd prefer a mix of both."],
      d: ["Do you work from home or in the office?", "A bit of both. I'm at home three days a week.", "What do you like about it?", "I don't have to sit in traffic, so I save two hours a day.", "And what's the downside?", "It's hard to stop working. I check emails at ten at night.", "How do you deal with that?", "I've started closing my laptop at six and going for a walk."],
      q: ["Would you rather work at home or in an office?", "What makes it hard to concentrate at home?", "How do you separate work and free time?", "How can a team stay close online?", "Which jobs can never be done from home?", "Will offices disappear in the future?"],
      s: ["Your boss wants everyone back in the office, and you make your case.", "Your child or pet interrupts an important video call."]
    },
    "startup": {
      p: ["We'd need to find investors first.", "I'd start small and test the idea.", "What problem does it solve?", "We could break even within two years.", "It's a crowded market."],
      d: ["So, what's your business idea?", "I'd like to start a service that delivers home-cooked meals to elderly people.", "Interesting. What makes it different from other delivery services?", "Our drivers would stay and chat for ten minutes. Many older people are lonely.", "How would you make money?", "Families would pay a monthly fee, and we'd partner with local cooks.", "What's the biggest risk?", "Finding drivers we can trust. That's why I'd start with one neighbourhood."],
      q: ["What business would you start if money weren't a problem?", "Who would your customers be?", "How would you find your first ten customers?", "What could go wrong?", "Would you start it alone or with a partner?", "Why do so many new businesses fail?"],
      s: ["You have three minutes to pitch your idea to an investor.", "Your business partner wants to quit after six months."]
    },
    "networking": {
      p: ["What line of work are you in?", "How did you find this morning's talk?", "I'd love to hear more about that.", "Here's my card.", "I'm just going to grab another coffee."],
      d: ["Is this seat taken?", "No, please, go ahead. I'm Hoa, by the way.", "Nice to meet you, Hoa. I'm David. What do you do?", "I run a small design studio. How about you?", "I work in marketing for a travel company. Are you enjoying the event?", "Yes, the talk about branding was really useful. Did you see it?", "I missed it, unfortunately. What was the main idea?", "Basically, that people remember stories, not products. Shall I send you the slides?"],
      q: ["How would you introduce your work in twenty seconds?", "What are good opening questions?", "How do you join a group that is already talking?", "How do you leave a conversation politely?", "How do you follow up afterwards?", "Do you enjoy networking or hate it? Why?"],
      s: ["The person only talks about themselves.", "You meet someone from a company you want to work for.", "You have forgotten the name of someone you met last year."]
    },
    "school": {
      p: ["My school was near my house.", "My best subject was maths.", "The teacher was very strict.", "We had a lot of homework.", "I loved break time!"],
      d: ["What was your favourite subject at school?", "It was history.", "Why did you like it?", "Because the teacher told great stories.", "What subject was difficult for you?", "Maths! I never understood it.", "Did you wear a uniform?", "Yes, a white shirt and blue trousers."],
      q: ["Where did you go to school?", "What was your favourite subject?", "What subject was hard for you?", "What time did school start?", "What did you do at break time?", "What did you like or hate about school?"],
      s: ["You visit your old school and meet your teacher.", "A child asks you if school was fun."]
    },
    "learn-english": {
      p: ["I practise by watching films.", "I'm afraid of making mistakes.", "My listening is better than my speaking.", "I learn five new words a day.", "Could you correct me when I'm wrong?"],
      d: ["Why are you learning English?", "I need it for my job, and I love travelling.", "How long have you been learning it?", "For about three years, but not every day.", "What's the hardest part for you?", "Speaking! I understand a lot, but I can't answer quickly.", "What helps you most?", "Talking to people, even when I make mistakes."],
      q: ["Why is English important to you?", "What do you find easy, and what is hard?", "How do you practise every week?", "What was your best or funniest moment using English?", "What do you want to be able to do in six months?", "What advice would you give to a beginner?"],
      s: ["You meet a tourist and speak English for the first time.", "You explain to a new teacher what you need."]
    },
    "exams": {
      p: ["I crammed all night.", "I ran out of time.", "I did better than I expected.", "My mind went blank.", "I'm glad it's over!"],
      d: ["How was your exam?", "It was harder than I expected.", "Oh no! What was the problem?", "I ran out of time on the last question.", "Did you study a lot?", "Yes, but I studied the wrong chapter!", "When will you get the results?", "Next Friday. I'm so nervous!"],
      q: ["How do you usually prepare for an exam?", "How do you feel the night before?", "What was the hardest exam you've ever taken?", "Have you ever failed a test? What did you do?", "What helps you stay calm?", "Are exams a good way to test people?"],
      s: ["You help a nervous friend the night before an exam.", "You ask your teacher if you can take the test again."]
    },
    "study-abroad": {
      p: ["The tuition fees are really high.", "I'd have to get used to the food.", "I'd probably feel homesick at first.", "It would look great on my CV.", "I'm looking into scholarships."],
      d: ["Have you ever thought about studying abroad?", "Yes, I'd love to do a master's degree in Australia.", "Why Australia?", "The universities are excellent, and my aunt lives there.", "What worries you most about it?", "The cost, and following lectures in English.", "How are you preparing?", "I'm taking an English course and saving part of my salary every month."],
      q: ["Where would you study, and what?", "What would be the biggest benefit?", "What would you miss most about home?", "How would you deal with homesickness?", "How could you pay for it?", "Is a foreign degree always better?"],
      s: ["Your parents don't want you to go, and you try to convince them.", "You have just arrived and share a flat with students from other countries."]
    },
    "scholarship": {
      p: ["This field has fascinated me since I was a teenager.", "I led a team of volunteers for two years.", "It taught me to keep going when things got tough.", "I'd like to bring that knowledge back home.", "What sets me apart is …"],
      d: ["Thank you for joining us. Why did you choose this programme?", "It combines environmental science with policy, which is exactly where I'd like to make a difference.", "Could you tell us about an achievement you're proud of?", "I set up a recycling project at my university. Within a year, we had cut waste by a third.", "That's impressive. What was the greatest obstacle?", "Convincing people to change their habits. I learned to listen before I tried to persuade.", "How would this scholarship help your community?", "I plan to return and work with local schools on clean water projects."],
      q: ["Why do you deserve this scholarship?", "What are you most proud of?", "What have you learned from a failure?", "How will you use your degree?", "How would you contribute to university life?", "What would you do if you weren't chosen?"],
      s: ["The committee points out that your grades in one subject are low.", "You are asked a question you didn't prepare for at all.", "You have one minute for a closing statement."]
    },
    "teacher-memory": {
      p: ["He was strict but fair.", "She explained things so clearly.", "I was scared of him at first.", "He noticed that I was struggling.", "I'd love to meet her again."],
      d: ["Which teacher do you remember best?", "My literature teacher, Mrs Hanh.", "What was special about her?", "She read our stories aloud as if they were real books.", "How did that make you feel?", "Proud. I was shy, and it gave me confidence.", "Are you still in touch with her?", "Yes, I visit her every year on Teachers' Day."],
      q: ["Who was your favourite teacher?", "What did they teach?", "What did they look like, and what were they like?", "What did you learn from them?", "Was there a teacher you didn't like?", "What makes a great teacher?"],
      s: ["You meet that teacher in a café after many years.", "You give a short thank-you speech on Teachers' Day."]
    },
    "online-learning": {
      p: ["I can study at my own pace.", "It's easy to get distracted.", "I replay the difficult parts.", "You don't get the same feedback.", "I've never finished an online course!"],
      d: ["Have you ever taken an online course?", "Yes, I did one on photography last year.", "How was it?", "The videos were great, but I nearly gave up in the third week.", "What made you continue?", "I found a study partner, and we checked on each other every Sunday.", "Do you prefer online or face-to-face classes?", "For theory, online is fine. For speaking, I need real people."],
      q: ["What have you learned online?", "What are the main advantages?", "What makes people give up?", "Which subjects are difficult to learn online?", "How do you stay motivated?", "Will online courses replace universities?"],
      s: ["You help a parent who can't join an online class.", "You persuade a friend to take a course with you."]
    },
    "life-skills": {
      p: ["Nobody taught me how to manage money.", "You learn by making mistakes.", "Cooking should be taught at school.", "I had to figure it out by myself.", "It comes with experience."],
      d: ["What's the most useful skill you've learned outside school?", "Probably how to say no.", "That's interesting. Why?", "I used to agree to everything, and I was always exhausted.", "How did you learn it?", "The hard way! I got ill, and I realised something had to change.", "What should schools teach that they don't?", "Managing money. Many people get into debt in their first job."],
      q: ["What life skill are you good at?", "What skill do you wish you had learned earlier?", "Who taught you the most useful lesson?", "Should schools teach cooking, money or first aid?", "How do you teach a child to be independent?", "Which skill will matter most in the future?"],
      s: ["You teach your teacher a practical skill step by step.", "Your eighteen-year-old cousin is moving out, and you give advice."]
    },
    "movies": {
      p: ["I like funny films.", "The ending was very sad.", "My favourite actor is in it.", "I fell asleep in the middle!", "You should watch it."],
      d: ["Did you watch anything good this week?", "Yes, I watched a film about a lost dog.", "What kind of film is it?", "It's a comedy, but it's a bit sad too.", "Who did you watch it with?", "With my family.", "Did they like it?", "Yes! My mum cried at the end."],
      q: ["What kind of films do you like?", "What was the last film you watched?", "What was it about?", "Who is your favourite actor?", "Do you watch films at home or at the cinema?", "What film can you watch again and again?"],
      s: ["You and a friend choose a film for tonight.", "You buy tickets and snacks at the cinema."]
    },
    "music": {
      p: ["I love pop music.", "I can play the guitar a little.", "It makes me want to dance.", "I don't like loud music.", "Who's your favourite singer?"],
      d: ["What kind of music do you like?", "I like pop and old love songs.", "When do you listen to music?", "When I'm cooking or on the bus.", "Can you play an instrument?", "Yes, I can play the guitar a little.", "Really? Can you sing too?", "No! My voice is terrible!"],
      q: ["What music do you like?", "When do you listen to music?", "Who is your favourite singer or band?", "Can you play an instrument?", "Have you ever been to a concert?", "What song makes you happy?"],
      s: ["You invite a friend to a concert.", "You and a friend choose songs for a party."]
    },
    "books": {
      p: ["It's based on a true story.", "I couldn't get into it.", "It's a bit slow at the beginning.", "I read a few pages before bed.", "I can lend it to you if you like."],
      d: ["Are you reading anything at the moment?", "Yes, it's a story about a boy who travels alone.", "Is it good?", "Very good. I read half of it in one night!", "What happens in the story?", "He's looking for his brother, and he meets strange people.", "Would you recommend it?", "Definitely. I can lend it to you when I finish."],
      q: ["What was the last book you read?", "What was it about?", "Who was your favourite character?", "Did you read a lot as a child?", "Do you prefer paper books or e-books?", "Why do people read less today?"],
      s: ["You ask a bookshop assistant to help you find a gift.", "You and a friend disagree about the ending of a book."]
    },
    "games": {
      p: ["I'm stuck on level ten.", "You have to work as a team.", "I stayed up all night playing.", "Do you want to play with us?", "It's harder than it looks."],
      d: ["Do you play video games?", "Yes, I play a football game with my friends.", "How do you play it?", "You choose a team, and you play against other people online.", "Are you good at it?", "Not bad, but my little brother always beats me!", "How long do you play each day?", "About an hour. On weekends, a bit more."],
      q: ["What games do you play, or did you play?", "How do you play your favourite game?", "Do you play alone or with others?", "How much time is too much?", "Can games teach us anything?", "What game would you invent?"],
      s: ["You explain a game to someone who has never played one.", "You talk to a teenager who plays ten hours a day."]
    },
    "sports": {
      p: ["I play badminton every Sunday.", "Our team lost, but we played well.", "What's the score?", "I'm not very sporty.", "Which team do you support?"],
      d: ["Do you like sports?", "Yes, I love football.", "Do you play, or do you just watch?", "I play with my friends on Saturdays.", "What position do you play?", "I'm the goalkeeper.", "Which team do you support?", "Vietnam, of course!"],
      q: ["What sports do you like?", "Do you play or watch?", "Who is your favourite player?", "What sport did you play at school?", "What sport would you like to try?", "What sport is popular in your country?"],
      s: ["You watch a match with a friend and talk about it.", "You teach someone the simple rules of a sport."]
    },
    "festivals": {
      p: ["The whole house has to be cleaned first.", "We visit our relatives on the first day.", "Everything is decorated in red and yellow.", "We make square sticky rice cakes.", "Happy New Year! I wish you good health."],
      d: ["What's the biggest holiday in your country?", "It's Tet, our Lunar New Year.", "When is it?", "It's usually in late January or February.", "What do people do?", "They clean the house, cook special food and visit their families.", "What do children like most?", "The lucky money, of course!"],
      q: ["What is the most important holiday for your family?", "What do you eat?", "What do you do before the holiday?", "What must you not do on New Year's Day?", "How was it different when you were a child?", "Which festival in another country would you like to see?"],
      s: ["You invite a foreign friend to celebrate Tet with your family.", "A friend asks you what gift to bring."]
    },
    "photography": {
      p: ["I'm waiting for the right light.", "Could you take a photo of us?", "I like to take candid shots.", "I edit them on my phone.", "A good photo tells a story."],
      d: ["That's a beautiful photo. Did you take it?", "Yes, I took it at five in the morning at the fish market.", "So early! Why then?", "The light is soft, and people are too busy to notice me.", "What camera do you use?", "Just my phone, to be honest.", "What makes a photo special, in your opinion?", "A small detail that makes you wonder what happened next."],
      q: ["What do you like to photograph?", "Tell me about your favourite photo.", "Do you edit your photos?", "Do we take too many photos today?", "Is it OK to photograph strangers?", "Photo or video: which keeps a memory better?"],
      s: ["You ask a stranger to take a photo, but it comes out badly.", "You describe a photo so that your teacher can imagine it."]
    },
    "fashion": {
      p: ["It goes well with your jacket.", "I don't follow trends.", "It's comfortable but still smart.", "I bought it second-hand.", "That's not really my style."],
      d: ["I love your jacket! Is it new?", "No, I bought it in a second-hand shop.", "Really? It looks brand new.", "Thanks! It was only ten dollars.", "How would you describe your style?", "Simple and comfortable. I wear a lot of black.", "Do you follow fashion trends?", "Not really. I just buy what I like."],
      q: ["What do you usually wear?", "How would you describe your style?", "What do you wear to a wedding or an interview?", "Do you care about brands?", "What was in fashion when you were younger?", "Do clothes tell us who a person is?"],
      s: ["You help a friend choose clothes for a job interview.", "A friend asks your opinion about clothes you don't like."]
    },
    "dream-trip": {
      p: ["I've always been curious about Iceland.", "I'd stay there for at least a month.", "Money is the only problem!", "I'd travel light.", "I'd want to live like a local."],
      d: ["If you could go anywhere, where would you go?", "I'd go to Iceland.", "Why Iceland?", "I'd love to see the northern lights.", "Who would you go with?", "With my sister. She's a great travel partner.", "What would you do there?", "We'd rent a car and drive around the whole island."],
      q: ["Where would you go?", "Why there?", "Who would you take with you?", "What would you eat and see?", "How long would you stay?", "What is stopping you from going?"],
      s: ["You win a free trip, but you must leave tomorrow.", "You and a friend have different dream trips and can choose only one."]
    },
    "party": {
      p: ["How many people should we invite?", "Can you bring some drinks?", "What time should people arrive?", "Don't tell her anything!", "I've already booked a table."],
      d: ["Lan's birthday is next week. Let's plan a party!", "Great idea! Should it be a surprise?", "Yes! Where should we have it?", "We could have it at my place.", "Perfect. I'll make a cake.", "I'll buy the drinks and invite everyone.", "How do we get her there?", "I'll tell her we're having a small dinner."],
      q: ["What kind of parties do you like?", "What do you need for a party?", "Who does what?", "How do you keep a surprise?", "What was the best party you've ever been to?", "What do you do at a boring party?"],
      s: ["Lan calls you and asks what you are doing on Saturday.", "It rains, and your garden party must move inside.", "Twice as many people come as you invited."]
    },
    "new-friend": {
      p: ["How do you know Lan?", "Do you live near here?", "I love your shoes!", "Do you want something to drink?", "Can I have your number?"],
      d: ["Hi! Great party, isn't it?", "Yes, it is! I'm Nam, by the way.", "Hi, Nam. I'm Kate. How do you know Tom?", "We work together. And you?", "He's my neighbour. What do you do for fun?", "I like hiking and cooking.", "Me too! I went hiking last week.", "Cool! We should go together sometime."],
      q: ["How do you start talking to a stranger?", "What questions can you ask?", "What do you say when you have something in common?", "How do you ask for contact details?", "How do you end the chat?", "Is it easy for you to make friends?"],
      s: ["The other person is very shy.", "You forgot the person's name.", "You want to invite them for coffee next week."]
    },
    "invite": {
      p: ["Do you feel like seeing a film?", "That sounds like fun!", "What time shall we meet?", "Let me check and get back to you.", "I'm afraid I can't make it."],
      d: ["Hey, are you doing anything on Saturday?", "I don't think so. Why?", "Do you want to go to a concert with me?", "I'd love to! What time does it start?", "At seven thirty.", "Oh no, I have dinner with my parents until eight.", "That's a pity. How about Sunday lunch then?", "Sunday is perfect. Let's meet at noon."],
      q: ["How do you invite someone?", "How do you say yes with enthusiasm?", "How do you say no politely?", "How do you suggest another time?", "Is it OK to make up an excuse?", "Where do you usually meet friends?"],
      s: ["You don't really want to go, but you don't want to hurt your friend.", "You have to cancel at the last minute.", "Your friend wants to bring someone you don't like."]
    },
    "apologise": {
      p: ["I got stuck in traffic.", "I should have called you.", "I know how you feel.", "Lunch is on me.", "Can you forgive me?"],
      d: ["There you are! I've been waiting for forty minutes!", "I'm so sorry! My bus broke down.", "Why didn't you call me?", "My phone was dead. I should have charged it.", "I was worried about you.", "I know, and I feel terrible. Let me buy you lunch.", "Well... all right. But only if there's dessert!", "Of course! It won't happen again, I promise."],
      q: ["How do you say sorry for something small?", "How do you say sorry for something big?", "How do you explain without making excuses?", "How do you make it up to someone?", "What was the last thing you apologised for?", "Is it hard for you to say sorry?"],
      s: ["You broke something that your friend loves.", "You forgot your friend's birthday.", "Now your friend is late, and you accept the apology."]
    },
    "feelings": {
      p: ["I'm a bit down today.", "It means a lot to me.", "I burst out laughing.", "I couldn't hide my disappointment.", "I've got mixed feelings about it."],
      d: ["You're smiling a lot today! What's up?", "I've just heard that my sister is having a baby. I'm over the moon!", "Congratulations! How did she tell you?", "She sent me a photo of tiny shoes. I burst into tears.", "Happy tears, I hope!", "Definitely. But I'm also a bit sad because she lives so far away.", "That makes sense. Will you visit her?", "Yes, I'm already looking at flights."],
      q: ["How are you feeling today, and why?", "When were you last really happy?", "What makes you angry?", "How do you show that you're upset?", "Who do you talk to when you feel down?", "Are people in your country open about feelings?"],
      s: ["A friend says \"I'm fine\", but they clearly aren't.", "You have good news, but your friend has just had bad news."]
    },
    "advice": {
      p: ["It might be worth talking to someone.", "What's holding you back?", "On the plus side, …", "You could always try it for a few months.", "Whatever you decide, I'm on your side."],
      d: ["I don't know what to do. I've been offered a new job.", "That's great news! So what's the problem?", "The pay is better, but I'd have to move to another city.", "How do you feel about moving?", "Excited, but I'd miss my family and friends.", "If I were you, I'd write down the pros and cons.", "I did. It's about fifty-fifty!", "Then have you thought about asking for a trial period?"],
      q: ["Who do you go to for advice?", "What is the best advice you've ever received?", "How do you give advice without sounding bossy?", "What do you do if someone ignores your advice?", "Should you always tell a friend the truth?", "What advice would you give your younger self?"],
      s: ["Your friend rejects every suggestion you make.", "Your friend wants to quit without having a new job.", "Now you have a problem, and your teacher gives advice."]
    },
    "congrats": {
      p: ["I'm so happy for you!", "You must be so proud.", "That must be really disappointing.", "Don't be too hard on yourself.", "Better luck next time."],
      d: ["Guess what! I got the promotion!", "No way! Congratulations! You've worked so hard for it.", "Thank you! I still can't believe it.", "We have to celebrate. When are you free?", "Well, there's some bad news too. I failed my driving test again.", "Oh no, I'm sorry to hear that. What happened?", "I was so nervous that I forgot to look in the mirror.", "That could happen to anyone. You'll get it next time."],
      q: ["How do you congratulate a close friend, and how a boss?", "What do you say when someone gets bad news?", "What should you not say to someone who is sad?", "When did someone comfort you well?", "How do you celebrate good news?", "Is it harder to share good news or bad news?"],
      s: ["Your friend is getting married.", "Your friend didn't get into the university they wanted.", "Your friend tells you their pet has died."]
    },
    "disagree": {
      p: ["That's a fair point, however …", "I'm afraid I see it differently.", "Have you considered the cost?", "Let's agree to disagree.", "I take your point about the weather."],
      d: ["I really think the company trip should be at the beach.", "I can see why, but we've been to the beach three years running.", "Because everyone loves it! Why change something that works?", "That's a fair point, but some people don't swim, and they get bored.", "So what would you suggest?", "How about the mountains? There'd be something for everyone.", "The mountains? It's too far, and it might rain.", "True, it's a longer drive, but couldn't we stay an extra night?"],
      q: ["How do you disagree with a friend, and how with a boss?", "What phrases soften a disagreement?", "When is it better to stay quiet?", "How do you react when someone disagrees with you?", "Is direct disagreement rude in your culture?", "Tell me about a time you changed your mind."],
      s: ["The other person gets upset.", "You both want a compromise in the next two minutes.", "Now you disagree about whether the trip should be at the weekend."]
    },
    "call-friend": {
      p: ["I was just thinking about you!", "What's new with you?", "You sound different!", "I'd better go now.", "Say hi to your family for me."],
      d: ["Hello?", "Hi, Peter! It's Hung. Do you remember me?", "Hung! Of course! How have you been?", "I've been great. I've got a new job!", "Wow, congratulations! Where?", "At a hotel near the beach. What about you?", "I got married last month!", "No way! Why didn't you tell me?"],
      q: ["Who would you like to call today?", "What news do you have?", "How do you react to surprising news?", "What questions do you ask an old friend?", "How do you end a phone call?", "How do you keep in touch with friends far away?"],
      s: ["Your friend is in a noisy place and can't hear you.", "You call to ask for a favour after a long silence.", "Your friend is moving abroad next week."]
    },
    "compliments": {
      p: ["You look great today!", "That was really thoughtful of you.", "You've got a great sense of humour.", "I really admire your patience.", "Oh, it's nothing, really."],
      d: ["Wow, this soup is delicious! Did you make it?", "Yes, I did. I'm glad you like it.", "You're such a good cook!", "Thank you! I learned from my grandmother.", "And I love your kitchen. It's so bright.", "That's very kind of you. We painted it ourselves.", "You did an amazing job!", "Thanks! You should come more often!"],
      q: ["What compliment did you last receive?", "How do you answer a compliment?", "What can you compliment a colleague on?", "Do people give many compliments in your culture?", "Is it possible to give too many compliments?", "Who would you like to say something nice to?"],
      s: ["A friend has a new haircut, and you're not sure you like it.", "A colleague gives a great presentation."]
    },
    "tech": {
      p: ["I can't keep up with all these new apps.", "It saves me hours every week.", "I'm worried about my privacy.", "It can't replace human contact.", "Technology is only as good as the people who use it."],
      d: ["Do you use AI in your daily life?", "Yes, I use it to check my emails and plan my trips.", "Do you trust it?", "Mostly, but I always double-check important information.", "Are you worried it might take people's jobs?", "A little. I think some jobs will change rather than disappear.", "What would you never let a machine do?", "Raise my children. They need real human love."],
      q: ["What technology do you use every day?", "What invention changed your life most?", "What worries you about AI?", "Which jobs can a robot never do?", "Should children learn to use AI at school?", "What will daily life look like in twenty years?"],
      s: ["You teach a grandparent to use a new app.", "You persuade a friend who refuses to use a smartphone."]
    },
    "environment": {
      p: ["I bring my own bag when I go shopping.", "We throw away far too much food.", "Every little helps.", "Companies need to take responsibility.", "If we don't act now, it'll be too late."],
      d: ["What's the biggest environmental problem where you live?", "Air pollution. Some mornings you can't see the end of the street.", "What causes it?", "Mostly traffic and burning rubbish.", "What do you do to help?", "I cycle to work twice a week, and I never use plastic straws.", "Do small actions really make a difference?", "On their own, not much. But when millions of people do them, they do."],
      q: ["What environmental problem worries you most?", "What do you do to help?", "What is hard to give up?", "Who is more responsible: people or companies?", "Should plastic bags be banned?", "How will the climate change your country?"],
      s: ["You ask a café owner to stop using plastic cups.", "You plan a clean-up day with your neighbours."]
    },
    "city-country": {
      p: ["Everything is on your doorstep.", "The cost of living is much lower.", "There's not much to do in the evening.", "I'd miss the fresh air.", "I could never live anywhere else."],
      d: ["Do you prefer the city or the countryside?", "I live in the city, but I dream about the countryside.", "What attracts you to it?", "The fresh air and the quiet. Here, I hear traffic all night.", "But wouldn't you get bored?", "Maybe at first. I'd have a garden and some chickens.", "What would you miss about the city?", "The cafés and my friends, and being close to a good hospital."],
      q: ["Where do you live now, and do you like it?", "What are the main advantages of each place?", "Where is better for children?", "Where is better for old people?", "Why do so many young people move to cities?", "Where would you like to live in twenty years?"],
      s: ["You try to persuade a city friend to move to a village.", "A family member from the countryside visits you in the city for the first time."]
    },
    "money": {
      p: ["I'm broke until the end of the month.", "It was a waste of money.", "I set aside ten per cent of my salary.", "It's not worth the price.", "I splashed out on a new phone."],
      d: ["Are you a saver or a spender?", "I'd like to be a saver, but I'm definitely a spender!", "What do you spend most on?", "Eating out. I hardly ever cook.", "Have you tried making a budget?", "Yes, I use an app now. It was a shock to see the numbers!", "Did it change anything?", "It did. I cut my coffee budget in half and started saving for a trip."],
      q: ["Are you good with money?", "What was your best or worst purchase?", "What are you saving for?", "How should parents teach children about money?", "Can money buy happiness?", "What would you do if you won a large sum?"],
      s: ["A friend asks to borrow money from you.", "You and your partner disagree about a big purchase."]
    },
    "culture": {
      p: ["It's considered polite to take off your shoes.", "I was shocked when I first saw it.", "People there are more direct than we are.", "It took me a while to get used to it.", "There's no right or wrong, it's just different."],
      d: ["What surprised you when you first met foreigners?", "They called their teacher by his first name!", "That's normal in some countries. How is it in Vietnam?", "We use different words depending on age, like uncle or older sister.", "So how do you talk to a stranger?", "We often ask their age first. Foreigners sometimes find that rude.", "I see! It isn't rude at all, then?", "No, we just want to use the right word to show respect."],
      q: ["What custom in your country surprises foreigners?", "What is polite in your culture but strange elsewhere?", "Have you ever had a cultural misunderstanding?", "How do people greet each other?", "What foreign custom do you like?", "How should visitors behave in a home?"],
      s: ["You prepare a friend for their first dinner with a local family.", "A foreign colleague offends someone without knowing it."]
    },
    "news": {
      p: ["It's been all over the news.", "I take it with a pinch of salt.", "According to the report, …", "The story has been blown out of proportion.", "It raises some difficult questions."],
      d: ["Have you been following the news lately?", "On and off. I read an article about a city that banned cars from its centre.", "What did you make of it?", "At first I thought it was extreme, but apparently shops there are doing better than before.", "Do you trust what you read?", "It depends on the source. I usually compare at least two.", "How do you spot fake news?", "If the headline makes me furious, I check it twice."],
      q: ["Where do you get your news?", "What story caught your attention recently?", "How do you decide whether it's true?", "Is there too much bad news?", "Should people pay for quality journalism?", "How has social media changed the news?"],
      s: ["A relative shares a story that you know is false.", "You are a journalist interviewing a local hero."]
    },
    "future-work": {
      p: ["People will need to retrain several times.", "The four-day week could become the norm.", "Routine tasks will go first.", "Creativity will be in high demand.", "It's hard to predict what will happen."],
      d: ["Do you think your job will exist in twenty years?", "Parts of it will. I'm an accountant, and software already does the routine work.", "Does that worry you?", "It did at first, but now I spend more time advising people, which I prefer.", "What skills will matter most?", "Being able to learn quickly and work with people from anywhere.", "What about people who can't adapt?", "That's the real challenge. Governments will have to invest in training."],
      q: ["Which jobs are most likely to disappear?", "What new jobs might appear?", "Would you like a four-day week?", "How can older workers keep up?", "Should companies pay to retrain their staff?", "What does a good job look like to you?"],
      s: ["You tell a teenager what to study for the future.", "Your company wants to replace part of your team with software."]
    },
    "social-impact": {
      p: ["People only post their best moments.", "It gives a voice to everyone.", "It can spread false information in seconds.", "I took a break from it last year.", "The key is how we use it."],
      d: ["Do you think social media does more harm than good?", "On balance, I'd say it does more good, but only if you're careful.", "In what way careful?", "You have to remember that people only show the highlights of their lives.", "Has it ever affected you?", "Yes. After my exams, everyone seemed successful except me.", "What did you do about it?", "I unfollowed a lot of accounts and called my friends instead."],
      q: ["How does social media affect friendships?", "Why do people compare themselves with others?", "Should there be a minimum age?", "Has it changed how people behave in public?", "Would you ever delete all your accounts?", "Who should control harmful content?"],
      s: ["You talk to a teenager who wants to be an influencer.", "You argue for or against banning phones in schools."]
    },
    "traffic": {
      p: ["I was stuck in traffic for an hour.", "They're building a new metro line.", "Too many people drive alone.", "Parking is a nightmare.", "It would cut pollution as well."],
      d: ["How's the traffic in your city?", "It's a nightmare at five o'clock. Nothing moves.", "Why is it so bad?", "There are too many motorbikes, and the roads are narrow.", "What has the city done about it?", "They've built a metro line, but it only covers a small area.", "Would you leave your motorbike at home?", "If the buses were on time, I would."],
      q: ["How bad is the traffic where you live?", "What are the main causes?", "How does it affect people's lives?", "What solutions have worked?", "Should people pay to drive in the city centre?", "Would you give up your car or motorbike?"],
      s: ["You are at a town meeting and suggest one solution.", "A driver and a cyclist argue about who should have more space."]
    },
    "volunteer": {
      p: ["I signed up to help at a food bank.", "It opened my eyes.", "You get more than you give.", "We raised two thousand dollars.", "Anyone can do it, even for an hour."],
      d: ["Have you ever done any volunteer work?", "Yes, I taught English to children in a mountain village last summer.", "What was that like?", "Exhausting, but wonderful. We had thirty kids and one whiteboard!", "What did you learn from it?", "That you don't need much to make a child happy.", "Would you do it again?", "Definitely. I'd stay longer next time, though."],
      q: ["Have you ever helped people you didn't know?", "What cause do you care about?", "Why do people volunteer?", "What stops people from helping?", "Should students have to do volunteer work?", "What could you do in your own neighbourhood?"],
      s: ["You try to get a busy friend to join a charity event.", "You interview to volunteer at an animal shelter."]
    },
    "small-talk": {
      p: ["How do you know each other?", "Have you been here long?", "It's so crowded today, isn't it?", "I couldn't agree more.", "Anyway, it was nice talking to you."],
      d: ["Hi! This queue is so long, isn't it?", "I know! I've been here for twenty minutes.", "Do you come here often?", "Every Friday. The cakes are worth it!", "Really? Which one is the best?", "The lemon cake. It's amazing.", "Oh, I'll try that then. Thanks!", "You're welcome. Enjoy your cake!"],
      q: ["What are safe topics for small talk?", "What topics should you avoid?", "How do you show that you're listening?", "How do you keep a chat going?", "How do you end it politely?", "Do you like talking to strangers?"],
      s: ["You sit next to someone on a long flight.", "You are in a lift with your boss.", "The other person only answers \"yes\" and \"no\"."]
    },
    "storytelling": {
      p: ["You'll never guess what happened.", "It all started when …", "Just as I was about to leave, …", "I couldn't believe my eyes.", "And that's why I never …"],
      d: ["Tell me something funny that happened to you.", "OK, so this one time, I was running for a bus in my new white shoes.", "Oh no, I can see where this is going.", "Just as I reached the door, I stepped into a huge puddle.", "Did you catch the bus?", "Yes, but then everyone started laughing. I had a leaf on my head too!", "How embarrassing! What did you do?", "I took a bow. In the end, I made two friends on that bus."],
      q: ["What is the funniest thing that has happened to you?", "What is the scariest?", "How do you start a story well?", "How do you build suspense?", "Which feelings can you add?", "Can you tell the same story again in one minute?"],
      s: ["You tell a story, but one detail is a lie, and your teacher guesses which.", "You and your teacher invent a story together, one sentence each."]
    },
    "describe": {
      p: ["He's in his forties.", "She's wearing a red scarf.", "He always looks friendly.", "The walls are covered with photos.", "It smells of fresh bread."],
      d: ["Can you describe your best friend?", "He's tall and thin, and he wears glasses.", "What colour is his hair?", "It's short and dark brown.", "What's he like as a person?", "He's quiet, but he's very funny.", "Where do you usually meet?", "In a small café with old wooden tables and soft music."],
      q: ["What does your best friend look like?", "What are they usually wearing?", "What can you see around you right now?", "What does your favourite place look like?", "What can you hear and smell there?", "Can you describe a famous person without saying the name?"],
      s: ["You are meeting someone at the station and describe yourself on the phone.", "You describe a lost child's clothes and face to a guard."]
    },
    "debate": {
      p: ["Let me put it another way.", "There are two sides to this.", "Where's the proof for that?", "You're overlooking one important fact.", "On balance, I still believe …"],
      d: ["I'd argue that homework should be banned. Children need time to play.", "I see your point, but practice at home helps them remember what they learned.", "Does it? Many children simply copy the answers.", "That may be true for some, yet good homework makes them think for themselves.", "What about families who can't help their children?", "That's a serious issue. Schools could offer study clubs in the afternoon.", "So you admit that homework at home is unfair?", "I admit it can be. My point is that we should improve it, not ban it."],
      q: ["Should homework be banned?", "Is it better to be rich or to have free time?", "Should everyone learn to cook?", "What makes an argument strong?", "How do you answer a point you can't deny?", "Can you argue for the side you don't agree with?"],
      s: ["Swap sides and argue the opposite.", "You have thirty seconds for a closing statement.", "Debate: \"Zoos should be closed.\""]
    },
    "pronunciation": {
      p: ["She sells fresh fish.", "I think these three things are great.", "He walked, played and waited.", "I'd like a glass of water, please.", "Where do you want to go? ↘"],
      d: ["Listen: \"ship\", \"sheep\". Can you hear the difference?", "Yes. Ship is short, and sheep is long.", "Good. Now say \"I think it's Thursday.\"", "I think it's Thursday.", "Now the endings: \"books\", \"bags\", \"boxes\".", "Books, bags, boxes.", "Now ask me: \"Are you coming with us?\"", "Are you coming with us?"],
      q: ["Can you say \"ship\" and \"sheep\"?", "Can you say \"live\" and \"leave\"?", "Can you say \"rice\", \"rise\" and \"right\"?", "Can you say \"worked\", \"lived\" and \"wanted\"?", "Which word is stressed: \"I want TEA, not coffee\"?", "Which English sound is hardest for you?"],
      s: ["Say the same sentence happily, sadly and angrily.", "Say \"really\" as a question, then as an answer."]
    },
    "ielts-1": {
      p: ["I'm quite keen on …", "To tell you the truth, …", "I'd have to say …", "Not as often as I'd like to.", "I suppose it's because …"],
      d: ["Let's talk about where you live. Do you live in a house or a flat?", "I live in a flat, actually. It's on the tenth floor, so I've got a lovely view of the river.", "What do you like about your area?", "Well, mainly how convenient it is. There's a market and a park within five minutes' walk.", "Is there anything you'd change?", "To be honest, I'd reduce the noise. The street is busy until midnight.", "Do you often have visitors?", "Not as often as I'd like, but my cousins usually drop by on Sundays."],
      q: ["Do you work or are you a student?", "What do you like most about your hometown?", "How often do you read books?", "Do you prefer mornings or evenings?", "What kind of music do you enjoy?", "How do you usually spend your weekends?"],
      s: ["Answer three questions on food with a reason and an example each.", "Answer three questions on technology, using a different opening each time."]
    },
    "ielts-2": {
      p: ["The person I'd like to describe is …", "It happened about two years ago.", "I remember feeling …", "What struck me most was …", "If I had the chance, I'd do it again."],
      d: ["Your topic is: describe a trip you enjoyed. You have one minute to prepare.", "Thank you. I'd like to talk about a trip to Da Lat that I took two years ago with my best friend.", "Please go on.", "We went there because we both needed a break from work. We stayed in a wooden house surrounded by pine trees.", "What did you do there?", "We rented an old motorbike and drove to a small lake. It started to rain, so a farmer invited us in for tea.", "Why was it memorable?", "Because of that farmer. Looking back, his kindness was far more special than the scenery."],
      q: ["Describe a person who has influenced you.", "Describe a place you'd like to visit again.", "Describe an object that is important to you.", "Describe a time you helped someone.", "Describe a skill you would like to learn.", "Describe a memorable meal."],
      s: ["Give the same talk again with a stronger opening and ending.", "Give a new talk with no preparation time."]
    },
    "ielts-3": {
      p: ["It largely depends on …", "There's a strong case for …", "This is likely to change because …", "One possible explanation is that …", "By contrast, older generations …"],
      d: ["Why do you think people travel more today than in the past?", "I'd say the main reason is cost. Flights used to be a luxury, whereas now many families can afford them.", "Does tourism always benefit local people?", "Not necessarily. It creates jobs, but it can also push up prices and damage traditional ways of life.", "How could that be avoided?", "One option would be to limit visitor numbers and invest the income in local schools and roads.", "Will virtual travel replace real travel one day?", "I doubt it. It might complement it, but people travel for smells, tastes and chance meetings."],
      q: ["Why do some people dislike change?", "How has family life changed in recent decades?", "Should governments spend more on art or on sport?", "Is success more about luck or hard work?", "How might education look in fifty years?", "Do advertisements influence people more than they realise?"],
      s: ["Give a two-sided answer: advantages, disadvantages and your view.", "Speculate about the future using \"may\", \"might\" and \"is likely to\"."]
    },
    "quick-fire": {
      p: ["Absolutely!", "No way!", "It depends.", "Neither, to be honest.", "That's a tough one!"],
      d: ["Ready? Tea or coffee?", "Coffee, definitely!", "Beach or mountains?", "Mountains, because it's cooler.", "What did you have for breakfast?", "Bread and eggs.", "One word to describe today?", "Busy!"],
      q: ["Cats or dogs? Why?", "What's your favourite colour?", "What did you do last night?", "What's in your bag right now?", "What would you buy with one hundred dollars?", "Name three things that make you happy."],
      s: ["Answer ten questions in one minute, no pauses.", "Swap roles: you ask your teacher ten quick questions.", "Answer without using \"yes\" or \"no\"."]
    },
    "how-to": {
      p: ["Make sure you have everything ready.", "Whatever you do, don't …", "The trick is to …", "While that's cooking, …", "And that's it! It's that simple."],
      d: ["You make great coffee. How do you do it?", "It's easy. First, you need fresh beans and a small filter.", "OK, and then?", "Put two spoons of ground coffee in the filter and press it gently.", "How much water do I add?", "Just a little at first. Wait thirty seconds, then fill it up.", "What if it drips too fast?", "Then you haven't pressed it enough. Be patient, the slower, the better."],
      q: ["What are you good at that you could teach?", "What do you need before you start?", "What are the steps in order?", "What mistake do beginners make?", "What is your secret tip?", "What would you like someone to teach you?"],
      s: ["Your teacher follows your steps and gets one wrong, so you correct them.", "Explain how to get a passport or a driving licence in your country."]
    },
    "opinions": {
      p: ["If you ask me, …", "I couldn't agree more.", "I'm not so sure about that.", "It's a matter of taste.", "I used to think so, but …"],
      d: ["Do you think people should work from home?", "Personally, I think two or three days a week is ideal.", "Why not every day?", "Mainly because you lose contact with your team. For instance, I solve problems faster when we're in one room.", "Some people say offices are a waste of time.", "I can see why, but it depends on the job.", "So who should decide: the boss or the worker?", "If you ask me, they should decide together."],
      q: ["Is it better to live alone or with family?", "Should school start later in the morning?", "Is breakfast the most important meal?", "Are books better than films?", "Should people retire at sixty?", "Is it OK to be late to a party?"],
      s: ["Your teacher disagrees with everything you say, politely.", "Give your opinion in three parts: view, reason, example."]
    },
    "numbers": {
      p: ["My phone number is …", "It's a quarter past three.", "It costs twelve dollars fifty.", "I was born in nineteen ninety-eight.", "There are about two hundred people."],
      d: ["What's the date today?", "It's the third of June.", "What time does the class start?", "At half past six.", "How much is the book?", "It's fourteen dollars.", "Fourteen or forty?", "Fourteen. One, four."],
      q: ["What's your phone number? (You can invent one.)", "What time is it now?", "When is your birthday?", "How much is a coffee where you live?", "What year did you start school?", "How many people live in your city?"],
      s: ["You write down an order by phone with prices and dates.", "You book tickets and check the date, the time and the price."]
    }
  };

  var GRAMMAR = {
    "g-a1-be": {
      x: ["We are from Vietnam.", "He is my best friend.", "I'm not hungry.", "They're at school now.", "It's very cold today.", "You aren't late.", "Is your mother a teacher? – Yes, she is."],
      e: [["She ___ a doctor.", "She is a doctor."], ["They ___ my friends.", "They are my friends."], ["Make it negative: I am tired.", "I'm not tired."], ["Make a question: He is at work.", "Is he at work?"], ["We ___ (not) busy today.", "We aren't busy today."], ["Make a question: You are ready.", "Are you ready?"], ["Answer \"no\": Is it cold?", "No, it isn't."]],
      d: ["Hi! Are you a new student?", "Yes, I am. I'm Lan.", "Where are you from, Lan?", "I'm from Hue. Are you the teacher?", "No, I'm not. I'm a student too!", "Oh! Nice to meet you."],
      q: ["How old are you?", "Are you tired today?", "Where is your phone now?", "Who is your best friend, and what is he or she like?", "Are your parents at home now?"],
      s: ["Two new classmates ask and answer questions about each other."]
    },
    "g-a1-pronouns": {
      x: ["My sister loves her cat.", "We live here. This is our house.", "He's looking for his keys.", "You're late, and your coffee is cold.", "They play with their children.", "I like my new job.", "The city is famous for its food."],
      e: [["This is Tom. ___ is my brother.", "He is my brother."], ["I have a sister. ___ name is Mai.", "Her name is Mai."], ["We love ___ dog.", "We love our dog."], ["They are in ___ car.", "They are in their car."], ["He is with ___ wife.", "He is with his wife."], ["Is this ___ (you) bag?", "Is this your bag?"], ["The cat is washing ___ face.", "The cat is washing its face."]],
      d: ["Who is this in the photo?", "That's my sister and her husband.", "Are these their children?", "Yes. His name is Bi, and her name is Na.", "And is this your house?", "No, it's their house. Our house is smaller."],
      q: ["What is your best friend's name?", "What does your father do? What is his job?", "What colour is your family's house?", "Do your neighbours have a pet? What is its name?", "What are your parents' names?"],
      s: ["Show a photo of a family and say who everyone is and what they have."]
    },
    "g-a1-articles": {
      x: ["She is an engineer.", "I need a new phone.", "The sun is very hot today.", "There's a man at the door. The man looks angry.", "I love dogs.", "The women are talking.", "He eats an egg every day."],
      e: [["I have ___ orange.", "I have an orange."], ["He is ___ doctor.", "He is a doctor."], ["Open ___ door, please. (We both see it.)", "Open the door, please."], ["One box, two ___ .", "Two boxes."], ["One man, three ___ .", "Three men."], ["She has ___ hour.", "She has an hour."], ["I like ___ cats. (all cats)", "I like cats."], ["One baby, four ___ .", "Four babies."]],
      d: ["What's in your bag?", "I have a book, an apple and two pens.", "Is the book good?", "Yes, it's a story about a teacher.", "Can I have the apple?", "Sure, you can have it."],
      q: ["What is in your bag or on your desk?", "What do people in your family do?", "What do you eat for breakfast?", "What animals do you like?", "What can you see in the room?"],
      s: ["Say what you need for a picnic; then talk about each thing again with \"the\"."]
    },
    "g-a1-this-that": {
      x: ["This coffee is great!", "That is my house over there.", "These are my children.", "Who is that girl by the window?", "Those bags are expensive.", "Is this your seat?", "I don't like these shoes."],
      e: [["(near, one) ___ is my bag.", "This is my bag."], ["(far, two) ___ are my friends.", "Those are my friends."], ["Make it plural: This book is old.", "These books are old."], ["Make it plural: That car is fast.", "Those cars are fast."], ["Make a question: Those are your keys.", "Are those your keys?"], ["Make it singular: These chairs are new.", "This chair is new."], ["(far, one) ___ man is my boss.", "That man is my boss."]],
      d: ["Hello! How much is this hat?", "That hat is five dollars.", "And these sunglasses?", "Those are ten dollars.", "Can I see that bag, please?", "This one? Sure, here you are."],
      q: ["What is this in your hand?", "What are those things on your table?", "Is that a window or a door over there?", "Who are those people in your favourite photo?", "How much is this phone you are using?"],
      s: ["Shop at a market: ask about things near you and far from you."]
    },
    "g-a1-there-is": {
      x: ["There are five people in my family.", "There isn't a bus today.", "There aren't any eggs.", "Is there a toilet here?", "There's some water on the floor.", "Are there any good cafés near you?", "There is a problem with my phone."],
      e: [["___ a park near here.", "There is a park near here."], ["___ three chairs in the kitchen.", "There are three chairs in the kitchen."], ["Make it negative: There is a lift.", "There isn't a lift."], ["Make a question: There are shops here.", "Are there any shops here?"], ["Make it negative: There are some apples.", "There aren't any apples."], ["Make a question: There is a bank near here.", "Is there a bank near here?"], ["Answer \"yes\": Are there any chairs?", "Yes, there are."]],
      d: ["Is there a supermarket near your house?", "Yes, there is. It's on my street.", "Are there any restaurants?", "Yes, there are four or five.", "Is there a park?", "No, there isn't, but there's a small lake."],
      q: ["What is there in your bedroom?", "How many people are there in your home?", "Is there a school near you?", "Are there any trees on your street?", "What isn't there in your town that you want?"],
      s: ["You want to rent a room, so ask what there is in it and near it."]
    },
    "g-a1-have": {
      x: ["She has long black hair.", "We don't have any milk.", "My phone has a good camera.", "Do they have children? – Yes, they do.", "I have a headache.", "He has a big family.", "It doesn't have a garden."],
      e: [["He ___ a new bike.", "He has a new bike."], ["They ___ two dogs.", "They have two dogs."], ["Make it negative: She has a brother.", "She doesn't have a brother."], ["Make it negative: I have time.", "I don't have time."], ["Make a question: You have a pen.", "Do you have a pen?"], ["Make a question: He has a job.", "Does he have a job?"], ["Answer \"no\": Does she have a car?", "No, she doesn't."]],
      d: ["Do you have any brothers or sisters?", "Yes, I have one brother.", "Does he have children?", "Yes, he has two girls.", "Do they have a pet?", "No, they don't. They have a lot of toys!"],
      q: ["Do you have any brothers or sisters?", "Does your best friend have a car?", "What do you have in your bag?", "What does your kitchen have?", "What don't you have, but want?"],
      s: ["Compare two homes: what each one has and doesn't have."]
    },
    "g-a1-present-simple": {
      x: ["We live near the beach.", "My father watches the news every evening.", "I don't eat meat.", "It rains a lot in July.", "Where do you work?", "She doesn't like coffee.", "They go to bed early.", "Does the shop open on Sundays?"],
      e: [["She ___ (drink) tea every morning.", "She drinks tea every morning."], ["He ___ (go) to work by bus.", "He goes to work by bus."], ["Make it negative: I like fish.", "I don't like fish."], ["Make it negative: She works here.", "She doesn't work here."], ["Make a question: You play tennis.", "Do you play tennis?"], ["Make a question: He speaks English.", "Does he speak English?"], ["My mum ___ (teach) maths.", "My mum teaches maths."], ["Answer \"yes\": Do they live here?", "Yes, they do."]],
      d: ["What do you do after work?", "I go home and cook dinner.", "Does your husband help you?", "Yes, he washes the dishes.", "Do you watch TV in the evening?", "No, we don't. We read or talk."],
      q: ["What time do you get up?", "What does your best friend do every day?", "What don't you like?", "How do you go to work or school?", "What does your family do on Sundays?"],
      s: ["Interview your teacher about a normal day, then tell the day back with \"she\" or \"he\"."]
    },
    "g-a1-frequency": {
      x: ["I sometimes cook dinner.", "My brother never does the dishes.", "They are often at the gym.", "Do you always drink coffee in the morning?", "We rarely eat out.", "She calls her mum every day.", "It's usually hot in May."],
      e: [["Add \"always\": I drink water in the morning.", "I always drink water in the morning."], ["Add \"never\": He is angry.", "He is never angry."], ["Add \"often\": They play football.", "They often play football."], ["Add \"usually\": She is at home at six.", "She is usually at home at six."], ["Add \"rarely\": We watch TV.", "We rarely watch TV."], ["Make a question with \"how often\": You go to the cinema.", "How often do you go to the cinema?"], ["Add \"sometimes\": I am late.", "I am sometimes late."]],
      d: ["How often do you cook?", "I usually cook on weekdays.", "And at the weekend?", "We often eat out.", "Do you ever eat fast food?", "Rarely. Maybe once a month."],
      q: ["How often do you exercise?", "What do you always do in the morning?", "What do you never eat?", "How often do you call your parents?", "What do you sometimes forget?"],
      s: ["Talk to a doctor about your habits and how often you do things."]
    },
    "g-a1-can": {
      x: ["My son can ride a bike.", "We can't hear you.", "Can you speak French? – No, I can't.", "You can sit here.", "I can't find my glasses.", "Birds can fly, but dogs can't.", "Can we go now, please?"],
      e: [["She ___ (sing) very well.", "She can sing very well."], ["Make it negative: I can drive.", "I can't drive."], ["Make a question: He can cook.", "Can he cook?"], ["Ask permission: use your phone.", "Can I use your phone, please?"], ["Ask for help: open the door.", "Can you open the door, please?"], ["Answer \"no\": Can you play the piano?", "No, I can't."], ["Fix it: He can to swim.", "He can swim."]],
      d: ["Can you cook?", "Yes, I can. I can make very good soup.", "Can you teach me?", "Sure! Can you come on Saturday?", "No, I can't. I work on Saturdays.", "OK. Can we do it on Sunday, then?"],
      q: ["What can you do well?", "What can't you do?", "Can anyone in your family play music?", "What could a baby do and not do? Use can and can't.", "What can people do in your town at the weekend?"],
      s: ["You are in a hotel and ask what you can and can't do there."]
    },
    "g-a1-present-continuous": {
      x: ["She's talking on the phone.", "We're waiting for the bus.", "It isn't raining now.", "Is he sleeping? – Yes, he is.", "I'm wearing a blue shirt.", "They're having lunch.", "Who are you calling?"],
      e: [["He ___ (read) a book now.", "He's reading a book now."], ["They ___ (run) in the park.", "They're running in the park."], ["Make it negative: I am working.", "I'm not working."], ["Make a question: She is cooking.", "Is she cooking?"], ["Now or every day? I ___ (drink) coffee every day.", "I drink coffee every day."], ["Now or every day? Look! It ___ (snow).", "Look! It's snowing."], ["What ___ you ___ (do)?", "What are you doing?"]],
      d: ["Hi! What are you doing?", "I'm cooking dinner. And you?", "I'm walking home from work.", "Is it raining there?", "No, it isn't. Are the kids doing their homework?", "No, they're playing games again!"],
      q: ["What are you doing right now?", "What are you wearing today?", "What is your family doing now?", "What do you usually do at this time?", "What is happening outside your window?"],
      s: ["Call a friend from a busy place and describe what everyone is doing."]
    },
    "g-a1-wh-questions": {
      x: ["What's your favourite colour?", "When is your birthday?", "Who is that man?", "Why are you sad?", "How do you spell your name?", "How much is this shirt?", "Where does your sister work?", "How old is your son?"],
      e: [["Ask about the place: I live in Hue.", "Where do you live?"], ["Ask about the time: The class starts at seven.", "When does the class start?"], ["Ask about the person: That is my teacher.", "Who is that?"], ["Ask about the reason: She is happy because it's Friday.", "Why is she happy?"], ["Ask about the price: It's ten dollars.", "How much is it?"], ["Ask about the number: I have three cats.", "How many cats do you have?"], ["Fix it: Where you work?", "Where do you work?"]],
      d: ["What's your name?", "I'm Hoa. What's yours?", "I'm Ben. Where do you live, Hoa?", "I live near the market. How do you know Anna?", "She's my cousin. Why are you laughing?", "Because she's my cousin too!"],
      q: ["Ask me about my family.", "Ask me about my job.", "Ask me about my home.", "Ask me about my last holiday.", "Ask me about my favourite food."],
      s: ["You are a journalist: interview your teacher with ten questions."]
    },
    "g-a1-prepositions": {
      x: ["The film starts at eight.", "We go swimming on Sundays.", "My birthday is in March.", "He's at the bus stop.", "The milk is in the fridge.", "I drink tea in the morning.", "There's a picture on the wall.", "She's at work until six."],
      e: [["I get up ___ six o'clock.", "I get up at six o'clock."], ["We have a test ___ Monday.", "We have a test on Monday."], ["It's cold ___ winter.", "It's cold in winter."], ["The cat is ___ the box.", "The cat is in the box."], ["Your phone is ___ the table.", "Your phone is on the table."], ["I'm waiting ___ the station.", "I'm waiting at the station."], ["She was born ___ 1999.", "She was born in 1999."], ["See you ___ the weekend.", "See you at the weekend."]],
      d: ["When is the party?", "It's on Saturday at seven.", "Where is it?", "It's at my house, in the garden.", "Is there parking?", "Yes, on the street in front of the house."],
      q: ["What time do you get up, and what do you do in the evening?", "When is your birthday?", "Where is your phone right now?", "What is on your desk?", "What do you do on Sundays?"],
      s: ["Make an appointment: agree on the day, time and exact place."]
    },
    "g-a1-imperatives": {
      x: ["Be quiet, please.", "Don't be late!", "Wash your hands first.", "Let's take a taxi.", "Have a nice day!", "Don't forget your keys.", "Let's not go today.", "Listen and repeat."],
      e: [["Tell someone to sit down.", "Sit down, please."], ["Tell someone not to run.", "Don't run."], ["Suggest going to the beach.", "Let's go to the beach."], ["Tell someone to be careful.", "Be careful."], ["Suggest not cooking tonight.", "Let's not cook tonight."], ["Tell someone not to worry.", "Don't worry."], ["Fix it: Let's to eat.", "Let's eat."]],
      d: ["How do I get to the café?", "Go straight and turn right at the school.", "OK. Is it far?", "No. Walk for two minutes.", "Let's go together!", "Good idea. Don't forget your umbrella!"],
      q: ["How do you make tea? Tell me step by step.", "What do you tell children every day?", "What should I do in a fire? Use commands.", "What do you say to invite a friend to do something?", "What rules are there in your home?"],
      s: ["Give directions from the station to your home; then suggest three things to do there."]
    },
    "g-a1-like-ing": {
      x: ["My kids enjoy playing outside.", "I don't like waiting.", "He'd like a glass of water.", "We'd like to book a table.", "Do you like cooking? – Yes, I love it.", "I hate being late.", "What would you like to do today?"],
      e: [["I love ___ (dance).", "I love dancing."], ["He enjoys ___ (read).", "He enjoys reading."], ["I'd like ___ (go) home now.", "I'd like to go home now."], ["Offer tea politely.", "Would you like some tea?"], ["Order a coffee politely.", "I'd like a coffee, please."], ["Hobby or wish now? She likes ___ (sing).", "She likes singing."], ["Make a question: You like swimming.", "Do you like swimming?"]],
      d: ["Would you like something to drink?", "Yes, please. I'd like some orange juice.", "Here you are. What do you like doing at weekends?", "I like hiking and taking photos.", "Would you like to come hiking with us on Sunday?", "I'd love to!"],
      q: ["What do you love doing?", "What do you hate doing at home?", "What would you like to eat tonight?", "Where would you like to go next year?", "What does your best friend enjoy doing?"],
      s: ["Invite a friend for dinner; ask what they like and what they would like."]
    },
    "g-a2-was-were": {
      x: ["The film was really good.", "We were in the same class.", "I wasn't hungry this morning.", "Was it expensive? – No, it wasn't.", "My parents were very strict.", "Where were you last night?", "It was cold and windy."],
      e: [["I ___ at work yesterday.", "I was at work yesterday."], ["They ___ tired after the trip.", "They were tired after the trip."], ["Make it negative: She was angry.", "She wasn't angry."], ["Make it negative: We were late.", "We weren't late."], ["Make a question: You were at home.", "Were you at home?"], ["Put in the past: It is sunny today.", "It was sunny yesterday."], ["Answer \"yes\": Was he there?", "Yes, he was."]],
      d: ["You weren't at the party on Saturday. Where were you?", "I was at home. I was ill.", "Oh no! Are you better now?", "Yes, thanks. How was the party?", "It was great! The food was amazing.", "Were many people there?"],
      q: ["Where were you at nine last night?", "What were you like as a child?", "How was your last holiday?", "Who was your favourite teacher?", "Was yesterday a good day? Why?"],
      s: ["Ask about an event your friend went to and you missed."]
    },
    "g-a2-past-simple": {
      x: ["I bought a new phone yesterday.", "She didn't come to work.", "We ate a lot of seafood.", "When did you get home?", "He taught me to swim.", "They lived here for ten years.", "I forgot my password again.", "Did it rain? – Yes, it did."],
      e: [["I ___ (watch) a film last night.", "I watched a film last night."], ["She ___ (go) to Hue last week.", "She went to Hue last week."], ["Make it negative: He called me.", "He didn't call me."], ["Make it negative: We saw them.", "We didn't see them."], ["Make a question: You had lunch.", "Did you have lunch?"], ["Make a question: She bought it online.", "Did she buy it online?"], ["They ___ (stop) at a café.", "They stopped at a café."], ["Fix it: I didn't went out.", "I didn't go out."]],
      d: ["What did you do last weekend?", "I went to the beach with my family.", "Did you swim?", "Yes, but the water was cold!", "Where did you stay?", "We stayed in a small hotel and ate fish every night."],
      q: ["What did you do yesterday evening?", "What did you eat for lunch yesterday?", "When did you start learning English?", "What did you do on your last birthday?", "What did you want to be when you were small?"],
      s: ["Tell the story of a day when everything went wrong."]
    },
    "g-a2-past-continuous": {
      x: ["I was sleeping when you called.", "They were arguing, so I left.", "It was raining all morning.", "She wasn't listening to me.", "He broke his leg while he was skiing.", "What were you doing when the lights went out?", "The sun was shining, and birds were singing."],
      e: [["I ___ (have) a shower when the phone rang.", "I was having a shower when the phone rang."], ["They ___ (play) when it started to rain.", "They were playing when it started to rain."], ["While I was cooking, I ___ (cut) my finger.", "While I was cooking, I cut my finger."], ["Make a question: You were driving.", "Were you driving?"], ["Make it negative: He was working.", "He wasn't working."], ["Join with \"when\": We were walking. We saw a snake.", "We were walking when we saw a snake."], ["Join with \"while\": I was reading. He was cooking.", "While I was reading, he was cooking."]],
      d: ["How did you break your phone?", "I was getting off the bus when I dropped it.", "Were you texting?", "No, I was looking for my keys!", "What happened then?", "While I was picking it up, someone stepped on it."],
      q: ["What were you doing at eight last night?", "What were you doing when you heard some big news?", "What were you wearing yesterday?", "Tell me about an accident: what were you doing when it happened?", "What was happening in your home this morning?"],
      s: ["A police officer asks where you were and what you were doing last night."]
    },
    "g-a2-future": {
      x: ["I'll help you with that bag.", "We're going to move house in June.", "Careful! You're going to fall!", "I think she'll pass the test.", "I'm not going to buy it.", "Will you be at home later?", "What are you going to do this weekend?", "Don't worry, I won't tell anyone."],
      e: [["Plan: I ___ (study) medicine next year.", "I'm going to study medicine next year."], ["Offer: The phone is ringing. I ___ (get) it!", "I'll get it!"], ["Prediction with evidence: Look at that car! It ___ (crash)!", "It's going to crash!"], ["Promise: I ___ (call) you tonight.", "I'll call you tonight."], ["Opinion: I think it ___ (be) hot tomorrow.", "I think it will be hot tomorrow."], ["Make a question: You are going to sell it.", "Are you going to sell it?"], ["Decide now in a café: I ___ (have) the soup.", "I'll have the soup."]],
      d: ["What are you going to do in the summer?", "I'm going to travel around the north.", "Wow! Who are you going to go with?", "With my brother. But we don't have a hotel yet.", "I know a good one. I'll send you the address.", "Thanks! I'll call them tonight."],
      q: ["What are you going to do tonight?", "What are you going to do next weekend?", "What do you think you'll be doing for work in ten years?", "What will the weather be like tomorrow?", "What promise will you make for this month?"],
      s: ["Plan a birthday party: say your plans and offer to do things."]
    },
    "g-a2-future-arrangements": {
      x: ["I'm seeing the dentist at three.", "We're not going out tonight.", "Is he coming to the meeting?", "They're getting married in May.", "I'm meeting Lan after work.", "What time are you leaving?", "My parents are staying with us next week."],
      e: [["I ___ (meet) my boss at ten tomorrow.", "I'm meeting my boss at ten tomorrow."], ["She ___ (fly) to Tokyo on Friday.", "She's flying to Tokyo on Friday."], ["Make it negative: We are going out tonight.", "We aren't going out tonight."], ["Make a question: He is coming on Sunday.", "Is he coming on Sunday?"], ["Arrangement: We have tickets. We ___ (see) a play tonight.", "We're seeing a play tonight."], ["Ask about someone's plans for Saturday.", "What are you doing on Saturday?"]],
      d: ["Are you free on Thursday?", "No, sorry. I'm having lunch with a client.", "What about Friday morning?", "I'm working from home on Friday. Come over!", "Great. What time are you starting work?", "At nine. Let's have coffee before that."],
      q: ["What are you doing tomorrow evening?", "Who are you meeting this week?", "Are you going anywhere next month?", "What are you doing on your next day off?", "Is anyone visiting you soon?"],
      s: ["Two busy friends compare calendars and find a time to meet."]
    },
    "g-a2-comparatives": {
      x: ["My brother is taller than me.", "This is the cheapest hotel in town.", "Trains are more comfortable than buses.", "Today is worse than yesterday.", "She's the funniest person I know.", "It's not as cold as last week.", "Which is bigger, a tiger or a lion?"],
      e: [["Compare: a car, a bike (fast).", "A car is faster than a bike."], ["Compare: gold, silver (expensive).", "Gold is more expensive than silver."], ["It's ___ (good) film of the year.", "It's the best film of the year."], ["She is ___ (happy) than before.", "She is happier than before."], ["This is ___ (difficult) question in the test.", "This is the most difficult question in the test."], ["My phone is ___ (bad) than yours.", "My phone is worse than yours."], ["Use \"as ... as\": Tom is tall. Ben is tall too.", "Tom is as tall as Ben."]],
      d: ["Which phone should I buy?", "This one is cheaper, but that one is faster.", "Which has the best camera?", "The black one. It's the most expensive, too.", "Is it heavier than mine?", "A little, but the battery is much better."],
      q: ["Compare your city with another city.", "Who is the oldest person in your family?", "What is the best film you've ever seen?", "Is English easier or harder than your language?", "What is the most beautiful place you know?"],
      s: ["You and a friend choose between three hotels for a holiday."]
    },
    "g-a2-quantifiers": {
      x: ["We have too much homework.", "There are a few chairs in the hall.", "I don't have many friends here.", "Is there any bread?", "She drinks a lot of water.", "There's a little milk left.", "How much money do you need?", "I'd like some advice."],
      e: [["How ___ sugar do you want?", "How much sugar do you want?"], ["How ___ apples are there?", "How many apples are there?"], ["There isn't ___ time.", "There isn't much time."], ["I have ___ friends in Paris (three or four).", "I have a few friends in Paris."], ["There's only ___ water left (not much).", "There's only a little water left."], ["We don't have ___ eggs.", "We don't have any eggs."], ["Would you like ___ tea?", "Would you like some tea?"]],
      d: ["What do we need for the soup?", "We need some carrots and a little salt.", "How many carrots?", "Just a few, maybe three.", "Do we have any onions?", "Yes, but we don't have much oil."],
      q: ["How much water do you drink a day?", "How many people live in your street?", "What do you have too much of?", "What is there in your fridge?", "How many hours do you sleep?"],
      s: ["Write a shopping list together for a dinner for six people."]
    },
    "g-a2-present-perfect": {
      x: ["I've never been to Japan.", "Have they arrived yet?", "She's already eaten.", "We've lived here since 2015.", "He's broken his arm.", "I've seen this film three times.", "They haven't told me anything.", "Has your sister ever flown?"],
      e: [["I ___ (see) that film.", "I've seen that film."], ["She ___ (never / try) sushi.", "She has never tried sushi."], ["Make a question with \"ever\": You ride a horse.", "Have you ever ridden a horse?"], ["Add \"yet\": I haven't finished.", "I haven't finished yet."], ["Add \"just\": He has left.", "He has just left."], ["Make it negative: They have paid.", "They haven't paid."], ["Fix it: I have went there.", "I have been there."]],
      d: ["Have you ever been to Da Lat?", "Yes, I've been there twice.", "Have you tried the strawberries there?", "Of course! Have you ever seen the flower festival?", "No, I haven't, but I've just booked a ticket!", "Lucky you! I've never been at that time."],
      q: ["What countries or cities have you visited?", "What is the strangest food you've ever eaten?", "Have you ever met someone famous?", "What have you done today?", "What haven't you done yet this week?"],
      s: ["Play \"never have I ever\" with your teacher, five sentences each."]
    },
    "g-a2-obligation": {
      x: ["I have to work on Saturday.", "You mustn't smoke here.", "She has to wear a uniform.", "We shouldn't be late.", "Do I have to pay now?", "He doesn't have to cook tonight.", "You should see a doctor.", "Children must be with an adult."],
      e: [["Rule: ___ your seat belt (wear).", "You must wear your seat belt."], ["Not necessary: You ___ (come) early.", "You don't have to come early."], ["Advice: He looks tired. He ___ (rest).", "He should rest."], ["Forbidden: You ___ (park) here.", "You mustn't park here."], ["Make a question: She has to go.", "Does she have to go?"], ["Advice not to: You ___ (eat) so much sugar.", "You shouldn't eat so much sugar."], ["Past: I ___ (work) last Sunday.", "I had to work last Sunday."]],
      d: ["What are the rules at your office?", "We have to start at eight, and we must wear a badge.", "Do you have to wear a suit?", "No, we don't. But we shouldn't wear shorts.", "Can you eat at your desk?", "No, we mustn't. We have to use the kitchen."],
      q: ["What do you have to do every day?", "What don't you have to do at weekends?", "What must drivers do in your country?", "What should I do to learn faster?", "What did you have to do as a child?"],
      s: ["Explain the rules of your home to a new flatmate and give some advice."]
    },
    "g-a2-adverbs-manner": {
      x: ["She sings beautifully.", "He drives too fast.", "They answered politely.", "I slept badly last night.", "Could you speak more slowly?", "We need to leave quietly.", "You did really well!", "He worked hard for this exam."],
      e: [["He is a careful driver. He drives ___ .", "He drives carefully."], ["She is a good cook. She cooks ___ .", "She cooks well."], ["They are fast runners. They run ___ .", "They run fast."], ["Adjective or adverb? The soup smells ___ (good).", "The soup smells good."], ["He is a hard worker. He works ___ .", "He works hard."], ["Please speak ___ (quiet).", "Please speak quietly."], ["Fix it: She dances good.", "She dances well."]],
      d: ["How was your driving test?", "Terrible! I started well, but then I parked badly.", "Were you nervous?", "Yes, I drove really slowly.", "What did the examiner say?", "He told me politely to practise more!"],
      q: ["What do you do well?", "What do you do badly?", "How do you drive or ride?", "How do you speak when you're angry?", "Who works really hard in your family?"],
      s: ["Describe how three people you know talk, walk and work."]
    },
    "g-a2-object-pronouns": {
      x: ["Give it to me, please.", "I saw them at the market.", "This seat is mine.", "Is this pen yours?", "She invited us to dinner.", "Those shoes aren't his.", "Our car is old, but theirs is new.", "Can you hear him?"],
      e: [["I know Mary. I know ___ .", "I know her."], ["This is my book. It's ___ .", "It's mine."], ["I like Tom and Ann. I like ___ .", "I like them."], ["That's our house. It's ___ .", "It's ours."], ["Call ___ (I) later.", "Call me later."], ["Is this your bag? Is it ___ ?", "Is it yours?"], ["He gave the keys to ___ (we).", "He gave the keys to us."]],
      d: ["Whose phone is this? Is it yours?", "No, mine is in my bag. Ask Peter.", "I asked him. It isn't his.", "What about Linda and Kim?", "I'll call them. Oh, it's ringing!", "Then it's theirs. Give it to me, and I'll take it to them."],
      q: ["Who helps you when you have a problem?", "Whose phone is better, yours or your friend's?", "Tell me about your parents: how often do you see them?", "What do people give you on your birthday?", "What thing is only yours at home?"],
      s: ["Sort out a box of lost things: ask whose each thing is."]
    },
    "g-a2-first-conditional": {
      x: ["If you're hungry, I'll make something.", "We'll miss the train if we don't hurry.", "If I see her, I'll tell her.", "What will you do if you fail?", "If it's sunny, we'll go to the beach.", "I won't go unless you come with me.", "She'll be happy if you call."],
      e: [["If it ___ (rain), we ___ (stay) in.", "If it rains, we'll stay in."], ["If you ___ (study), you ___ (pass).", "If you study, you'll pass."], ["I ___ (call) you if I ___ (be) late.", "I'll call you if I'm late."], ["If she ___ (not hurry), she ___ (miss) the bus.", "If she doesn't hurry, she'll miss the bus."], ["Finish: If I have time tonight, ...", "If I have time tonight, I'll watch a film."], ["Use \"unless\": If you don't try, you won't learn.", "You won't learn unless you try."], ["Fix it: If it will rain, I'll go home.", "If it rains, I'll go home."]],
      d: ["What will you do if it rains on Saturday?", "If it rains, we'll go to the cinema.", "And if the cinema is full?", "Then we'll eat pizza at my house.", "I'll bring dessert if you cook.", "Deal! But if you're late, I'll start without you."],
      q: ["What will you do if it's sunny this weekend?", "What will happen if you don't sleep enough?", "What will you buy if you get some extra money?", "If a friend visits you, where will you take them?", "What will you do if you miss the last bus?"],
      s: ["Plan a camping trip and answer \"What if...?\" questions."]
    },
    "g-a2-verb-patterns": {
      x: ["He decided to change jobs.", "I don't mind waiting.", "We hope to see you soon.", "She finished writing the report.", "They agreed to help us.", "I'm tired of eating rice.", "Would you like to join us?", "He avoids driving at night."],
      e: [["I want ___ (learn) Spanish.", "I want to learn Spanish."], ["She enjoys ___ (cook).", "She enjoys cooking."], ["We decided ___ (stay).", "We decided to stay."], ["He's good at ___ (draw).", "He's good at drawing."], ["They finished ___ (eat).", "They finished eating."], ["I hope ___ (see) you again.", "I hope to see you again."], ["Thank you for ___ (help) me.", "Thank you for helping me."], ["Fix it: I enjoy to swim.", "I enjoy swimming."]],
      d: ["What do you want to do this evening?", "I'd like to stay in and watch a film.", "Do you mind watching a comedy?", "Not at all. I promised to call my mum first, though.", "OK. I'll finish cooking, and then we can start.", "Great! I love watching films with popcorn."],
      q: ["What do you want to do next year?", "What do you enjoy doing with friends?", "What are you good at doing?", "What have you decided to change?", "What do you avoid doing?"],
      s: ["Talk about your future plans with a careers adviser."]
    },
    "g-a2-too-enough": {
      x: ["It's too late to call her.", "Is your room warm enough?", "There are too many people here.", "I didn't sleep enough.", "This box is too heavy for me.", "You're not tall enough to reach it.", "I spend too much money."],
      e: [["The soup is very hot. I can't eat it.", "The soup is too hot to eat."], ["He's 15. He can't drive. (old)", "He isn't old enough to drive."], ["We have three chairs for six people.", "We don't have enough chairs."], ["There is ___ noise in here.", "There is too much noise in here."], ["There are ___ cars on the road.", "There are too many cars on the road."], ["She's strong. She can lift it.", "She's strong enough to lift it."], ["Fix it: It's enough big.", "It's big enough."]],
      d: ["How's the new flat?", "It's nice, but it's too small for us.", "Is there enough space for a desk?", "No, there isn't. And the kitchen is too dark.", "Is it cheap enough?", "Yes, but it's too far from my office."],
      q: ["What is too expensive in your city?", "Do you get enough sleep?", "What do you do too much?", "Are you brave enough to try skydiving?", "What don't you have enough of?"],
      s: ["Try on clothes in a shop: say what is wrong with each piece."]
    },
    "g-b1-pp-vs-past": {
      x: ["I've already seen that film. I saw it last week.", "Have you ever been to Hue? – Yes, I went there in May.", "She's worked here since 2020.", "She worked there for two years, but then she left.", "He's just called.", "He called an hour ago.", "I haven't seen him today."],
      e: [["I ___ (see) him yesterday.", "I saw him yesterday."], ["I ___ (never / see) snow.", "I've never seen snow."], ["When ___ you ___ (buy) that car?", "When did you buy that car?"], ["She ___ (live) here since 2010.", "She has lived here since 2010."], ["We ___ (get) married in 2015.", "We got married in 2015."], ["___ you ___ (finish) yet?", "Have you finished yet?"], ["He ___ (leave) ten minutes ago.", "He left ten minutes ago."], ["Fix it: I have met her last year.", "I met her last year."]],
      d: ["Have you ever lost your passport?", "Yes, I have, actually. It happened in Bangkok.", "What did you do?", "I went to the embassy and waited all day.", "Have you been back there since?", "Yes, I've been twice, and I've never let go of my bag!"],
      q: ["What is the best place you've ever visited? When did you go?", "What have you done this week?", "How long have you known your best friend? Where did you meet?", "Have you ever broken something expensive? What happened?", "What did you do last night, and what have you done today?"],
      s: ["At an interview, talk about your experience and then give details with dates."]
    },
    "g-b1-ppc": {
      x: ["She's been working here since May.", "I've been trying to call you all day.", "Have you been crying?", "They haven't been sleeping well lately.", "He's out of breath because he's been running.", "We've been waiting for ages!", "I've read the book. (finished)", "I've been reading the book. (not finished)"],
      e: [["It started raining at six. It's still raining.", "It has been raining since six."], ["I started learning English two years ago.", "I've been learning English for two years."], ["How long / you / wait?", "How long have you been waiting?"], ["Your hands are dirty! What ___ you ___ (do)?", "What have you been doing?"], ["She ___ (study) all morning, so she's tired.", "She's been studying all morning, so she's tired."], ["Finished or not? I ___ (write) three emails.", "I've written three emails."], ["\"Know\" is a state: I ___ (know) him for years.", "I've known him for years."]],
      d: ["You look exhausted! What have you been doing?", "I've been painting the living room since seven.", "On your own?", "Yes. How long have you been standing there?", "Only a minute. How much have you done?", "I've finished two walls, but I've been working on this one for hours!"],
      q: ["What have you been doing today?", "How long have you been learning English?", "What have you been watching or reading recently?", "What have you been worrying about lately?", "How long have you been living in your home?"],
      s: ["Meet an old friend and catch up on what you've both been doing."]
    },
    "g-b1-past-perfect": {
      x: ["I realised I had left my keys at home.", "They had been married for ten years when they moved.", "Had you eaten before you came?", "He hadn't slept, so he looked awful.", "By the time we arrived, the film had started.", "She told me she had met him before.", "I couldn't pay because I had forgotten my card."],
      e: [["The train left. Then I arrived.", "When I arrived, the train had left."], ["I was hungry because I ___ (not eat).", "I was hungry because I hadn't eaten."], ["She ___ (never / fly) before that trip.", "She had never flown before that trip."], ["By the time he was thirty, he ___ (visit) forty countries.", "By the time he was thirty, he had visited forty countries."], ["Make a question: They had met before.", "Had they met before?"], ["He failed. He didn't study.", "He failed because he hadn't studied."], ["Order: We cooked dinner. Then they came.", "We had cooked dinner before they came."]],
      d: ["Why were you so upset yesterday?", "I got to the airport and realised I had forgotten my passport.", "Oh no! Had you checked your bag before you left?", "I had checked everything except that!", "Did you miss the flight?", "Yes. By the time I got back, the gate had closed."],
      q: ["What had you already done before nine this morning?", "Tell me about a time you forgot something important.", "What had you never done before you turned eighteen?", "Think of a surprise: what had people done to prepare it?", "Why were you tired or happy yesterday? What had happened?"],
      s: ["Come home to a mess and work out what had happened."]
    },
    "g-b1-used-to": {
      x: ["She used to have long hair.", "We didn't use to have the internet.", "My grandfather would tell us stories every night.", "There used to be a cinema here.", "Did your parents use to be strict?", "I used to hate vegetables, but now I love them.", "He never used to drink coffee."],
      e: [["I smoked before, but now I don't.", "I used to smoke."], ["There was a lake here before.", "There used to be a lake here."], ["Make it negative: She used to like fish.", "She didn't use to like fish."], ["Make a question: You used to live here.", "Did you use to live here?"], ["Repeated action, use \"would\": Every Sunday, we visited Grandma.", "Every Sunday, we would visit Grandma."], ["State, not \"would\": I ___ (have) a dog.", "I used to have a dog."], ["Fix it: I use to play chess.", "I used to play chess."]],
      d: ["Is this you in the photo? You look so different!", "Yes, I used to have curly hair.", "Did you use to wear glasses too?", "Yes, I hated them! My brother would hide them every morning.", "Did you two use to fight a lot?", "All the time! Now he's my best friend."],
      q: ["What did you use to do after school?", "What did you use to be afraid of?", "What food did you use to hate?", "What would your family do on holidays?", "What used to be in your town that isn't there now?"],
      s: ["Compare life today with your grandparents' life."]
    },
    "g-b1-second-conditional": {
      x: ["If I spoke Japanese, I'd move to Tokyo.", "She'd be happier if she worked less.", "If we had a garden, we'd grow tomatoes.", "I wouldn't do that if I were you.", "Where would you live if you could choose?", "If he weren't so lazy, he'd find a job.", "What would happen if nobody told the truth?"],
      e: [["I don't have a car, so I don't drive.", "If I had a car, I would drive."], ["If I ___ (be) rich, I ___ (travel) the world.", "If I were rich, I would travel the world."], ["What ___ you ___ (do) if you ___ (lose) your job?", "What would you do if you lost your job?"], ["Advice: You should rest.", "If I were you, I'd rest."], ["He's busy, so he can't help.", "If he weren't busy, he could help."], ["Finish: If I could fly, ...", "If I could fly, I'd visit my family every weekend."], ["Fix it: If I would have time, I would read.", "If I had time, I would read."]],
      d: ["What would you do if you found a wallet in the street?", "I'd look for a name inside and call the owner.", "What if there were no name?", "Then I'd take it to the police.", "And if it had a thousand dollars in it?", "I'd still take it, but I'd think about it for five minutes!"],
      q: ["What would you do if you won a million dollars?", "If you could have dinner with anyone, who would it be?", "What would you change if you were the president?", "If you could live in another time, when would you choose?", "What would you do if you couldn't use a phone for a week?"],
      s: ["You are on a desert island: discuss what you would do and take."]
    },
    "g-b1-passive": {
      x: ["The road is being repaired.", "English is spoken all over the world.", "The letters were sent yesterday.", "My bag has been found!", "The match will be shown on TV.", "Were you invited to the wedding?", "The cake was made by my sister.", "Breakfast isn't included."],
      e: [["They make cars in Hai Phong.", "Cars are made in Hai Phong."], ["Someone stole my bike.", "My bike was stolen."], ["They will open the bridge in May.", "The bridge will be opened in May."], ["Someone has cleaned the room.", "The room has been cleaned."], ["Make a question: The work was finished.", "Was the work finished?"], ["People grow rice here.", "Rice is grown here."], ["A famous artist painted it.", "It was painted by a famous artist."], ["They are building a school.", "A school is being built."]],
      d: ["This building is beautiful. When was it built?", "It was built in 1910 by a French company.", "Is it still used?", "Yes, it's used as a museum now. The roof was repaired last year.", "Are visitors allowed inside?", "Of course. Tickets are sold at the front gate."],
      q: ["What is made or grown in your area?", "When was your home built?", "What is your favourite dish made with?", "Have you ever been given a surprise present?", "What should be banned in your city?"],
      s: ["You are a guide: describe the history of a famous building."]
    },
    "g-b1-reported-speech": {
      x: ["He said he didn't feel well.", "She told me she had lost her job.", "They said they would be late.", "Mum said I could go.", "He told us he was moving to Hue.", "She said she had to leave early.", "I told him I'd seen the film before."],
      e: [["\"I'm hungry,\" he said.", "He said he was hungry."], ["\"I live in Hanoi,\" she told me.", "She told me she lived in Hanoi."], ["\"We will help you,\" they said.", "They said they would help me."], ["\"I can't swim,\" he said.", "He said he couldn't swim."], ["\"I bought a car,\" she said.", "She said she had bought a car."], ["\"I'm working today,\" he told her.", "He told her he was working that day."], ["Fix it: She said me she was ill.", "She told me she was ill."]],
      d: ["I talked to Nam yesterday.", "Really? What did he say?", "He said he was leaving his job.", "No way! Did he say why?", "He told me he had found something better in Da Nang.", "That's strange. He told me he would never leave Hanoi!"],
      q: ["What did your best friend tell you recently?", "What did your parents always say when you were small?", "What did someone promise you? Did they do it?", "What did your last teacher say about your English?", "Tell me something, and I will report it. Then swap."],
      s: ["Pass on a phone message from a client to your boss."]
    },
    "g-b1-relative-clauses": {
      x: ["That's the man who helped me.", "The phone that I bought is broken.", "I like films which make me think.", "The hotel where we stayed was lovely.", "She's the girl whose brother is a singer.", "Is this the book you were looking for?", "Do you remember the day when we met?"],
      e: [["Join: She's a doctor. She lives next door.", "She's the doctor who lives next door."], ["Join: This is the café. We met here.", "This is the café where we met."], ["Join: I have a friend. His mother is a judge.", "I have a friend whose mother is a judge."], ["Join: I lost the pen. You gave it to me.", "I lost the pen that you gave me."], ["Define \"a chef\".", "A chef is a person who cooks in a restaurant."], ["Define \"a fridge\".", "A fridge is a machine that keeps food cold."], ["Fix it: The man which called was angry.", "The man who called was angry."]],
      d: ["Who's that woman?", "Which one?", "The one who's wearing a red hat.", "Oh, she's the teacher whose class I took last year.", "Was that the class where you met Tom?", "Yes! It's the best course I've ever done."],
      q: ["Describe a person who changed your life.", "What's a place where you feel relaxed?", "What is something that you can't live without?", "What kind of people do you like working with?", "Do you have a friend whose job is unusual?"],
      s: ["Play a guessing game: define things and people without saying the word."]
    },
    "g-b1-deduction-present": {
      x: ["You must be joking!", "She can't be his mother. She's too young.", "They may be on holiday.", "He must know the answer.", "It could be a mistake.", "That can't be the right address.", "They must be having a party next door."],
      e: [["I'm sure he's rich.", "He must be rich."], ["I'm sure it isn't true.", "It can't be true."], ["Maybe she's ill.", "She might be ill."], ["The lights are on. (be at home)", "They must be at home."], ["He's just eaten. (be hungry)", "He can't be hungry."], ["Perhaps it's his brother.", "It could be his brother."], ["She's yawning. (be tired)", "She must be tired."]],
      d: ["Whose car is that outside?", "It might be Anna's. She has a red one.", "It can't be hers. She's in Singapore.", "Then it could be the neighbour's.", "There's a baby seat in it, so they must have a child.", "Oh, it must be my sister's! She said she might visit!"],
      q: ["Someone is ringing at midnight. Who could it be?", "Your friend isn't answering. Why?", "Look around you: what must have cost the most? Say \"It must be...\".", "A stranger is smiling at you. What might be the reason?", "A shop is empty. Why could that be?"],
      s: ["You find a bag with strange things in it; guess who the owner is."]
    },
    "g-b1-gerund-infinitive": {
      x: ["I forgot to call the bank.", "I'll never forget seeing the sea for the first time.", "We stopped to buy some water.", "Please stop talking.", "Try turning it off and on again.", "I tried to open the window, but it was stuck.", "Do you remember locking the door?", "I regret telling him."],
      e: [["He doesn't smoke any more. He stopped ___ .", "He stopped smoking."], ["We were tired, so we stopped ___ (rest).", "We stopped to rest."], ["Don't forget ___ (bring) your ID.", "Don't forget to bring your ID."], ["I remember ___ (play) here as a child.", "I remember playing here as a child."], ["Remember ___ (call) me tonight.", "Remember to call me tonight."], ["I can't sleep. Try ___ (drink) warm milk.", "Try drinking warm milk."], ["I tried ___ (lift) it, but it was too heavy.", "I tried to lift it, but it was too heavy."]],
      d: ["Did you remember to buy milk?", "Oh no, I forgot! I stopped to talk to Mai and lost track of time.", "Again? You need to stop forgetting things!", "I tried writing lists, but I lose them.", "Try using your phone.", "Good idea. I just need to remember to look at it!"],
      q: ["What do you often forget to do?", "What do you remember doing as a small child?", "What have you stopped doing?", "What have you tried to learn, but couldn't?", "Do you regret saying or buying anything?"],
      s: ["Give a forgetful friend advice about daily life."]
    },
    "g-b1-question-tags": {
      x: ["You speak French, don't you?", "She can't drive, can she?", "He's been here before, hasn't he?", "They won't be late, will they?", "You didn't tell him, did you?", "I'm right, aren't I?", "The food was great, wasn't it?", "Don't be late, will you?"],
      e: [["It's cold, ___ ?", "It's cold, isn't it?"], ["You like tea, ___ ?", "You like tea, don't you?"], ["She isn't coming, ___ ?", "She isn't coming, is she?"], ["They went home, ___ ?", "They went home, didn't they?"], ["He can swim, ___ ?", "He can swim, can't he?"], ["You haven't eaten, ___ ?", "You haven't eaten, have you?"], ["Let's go, ___ ?", "Let's go, shall we?"], ["We will win, ___ ?", "We will win, won't we?"]],
      d: ["You're new here, aren't you?", "Yes, I started on Monday. It's a big office, isn't it?", "It is! You haven't met the boss yet, have you?", "No. She's nice, isn't she?", "Very. You'll come for lunch with us, won't you?", "I'd love to! Let's go now, shall we?"],
      q: ["Guess three facts about me and check with a tag.", "Check something about today's weather.", "Check what I did yesterday.", "Check a fact about English.", "Check my plans for the weekend."],
      s: ["Chat with a stranger at a wedding and keep it going with question tags."]
    },
    "g-b1-indirect-questions": {
      x: ["Can you tell me how much this costs?", "I'd like to know why the flight was cancelled.", "Do you know if there's a bank near here?", "I'm not sure where I left it.", "Could you tell me what time it is?", "I wonder what he's thinking.", "Do you have any idea who that is?"],
      e: [["Where is the toilet? (Could you tell me)", "Could you tell me where the toilet is?"], ["What time does it close? (Do you know)", "Do you know what time it closes?"], ["Is he married? (I wonder)", "I wonder if he is married."], ["How much did it cost? (Can you tell me)", "Can you tell me how much it cost?"], ["Why did she leave? (I don't know)", "I don't know why she left."], ["Does this bus go to the centre? (Do you know)", "Do you know if this bus goes to the centre?"], ["Fix it: Can you tell me where is it?", "Can you tell me where it is?"]],
      d: ["Excuse me, could you tell me where platform five is?", "Yes, it's over there, behind the café.", "Thanks. Do you know if the train to Hue is on time?", "I'm not sure. I think there's a delay.", "Do you have any idea how long it'll be?", "I'm afraid not. I wonder if they'll make an announcement."],
      q: ["Ask me politely about my job.", "Ask me politely about my age.", "Ask politely about a price.", "Ask politely about opening hours.", "Say something you wonder about the future."],
      s: ["At a hotel reception, ask five very polite questions."]
    },
    "g-b2-third-mixed": {
      x: ["If you had told me, I would have helped.", "We wouldn't have got lost if we'd taken a map.", "If he hadn't been driving so fast, he wouldn't have crashed.", "I'd be rich now if I'd bought that land.", "What would you have done if you'd been me?", "If I'd slept more, I wouldn't be so tired today.", "She might have won if she had trained harder."],
      e: [["I didn't study, so I failed.", "If I had studied, I wouldn't have failed."], ["We were late because we missed the bus.", "If we hadn't missed the bus, we wouldn't have been late."], ["He didn't call, so I was worried.", "If he had called, I wouldn't have been worried."], ["I didn't learn to drive, so I can't drive now.", "If I had learned to drive, I could drive now."], ["I'm shy, so I didn't speak to her.", "If I weren't shy, I would have spoken to her."], ["Finish: If I had been born in another country, ...", "If I had been born in another country, I would speak another language."], ["Fix it: If I would have known, I had come.", "If I had known, I would have come."]],
      d: ["I can't believe we missed the wedding!", "If you'd set the alarm, we would have been on time.", "And if you hadn't lost the car keys, we would have left at eight!", "OK, if we'd taken a taxi, none of this would have happened.", "True. And we'd be eating cake right now.", "Next time, let's leave the night before."],
      q: ["What would have happened if you hadn't learned English?", "What would your life be like now if you had chosen another job?", "Think of a mistake: what would you have done differently?", "If you had been born a hundred years ago, what would you have been?", "Who would you never have met if you had stayed at home one day?"],
      s: ["Two friends argue about whose fault a disastrous holiday was."]
    },
    "g-b2-wish": {
      x: ["I wish I could sing.", "She wishes she had studied law.", "If only it weren't raining!", "I wish you'd listen to me.", "He wishes he hadn't sold the house.", "Don't you wish you were on a beach right now?", "I wish my neighbours would turn the music down."],
      e: [["I'm not tall.", "I wish I were taller."], ["I can't speak Chinese.", "I wish I could speak Chinese."], ["I ate too much.", "I wish I hadn't eaten so much."], ["He never washes up. It annoys me.", "I wish he would wash up."], ["I didn't bring an umbrella.", "If only I had brought an umbrella!"], ["We live far from the sea.", "I wish we lived closer to the sea."], ["Fix it: I wish I have more time.", "I wish I had more time."]],
      d: ["You look fed up. What's wrong?", "I wish I hadn't agreed to work this weekend.", "Why don't you tell your boss?", "I wish it were that easy! She never listens.", "I wish you would stand up for yourself.", "I know. If only I were as confident as you!"],
      q: ["What do you wish you could do?", "What do you wish you had done at school?", "What do you wish people would stop doing?", "What do you wish were different about your town?", "What do you wish you hadn't bought or said?"],
      s: ["Complain to a friend about your flat, your job and your last weekend."]
    },
    "g-b2-advanced-passive": {
      x: ["She had her hair cut yesterday.", "The suspect is thought to be abroad.", "I need to get my passport renewed.", "It is said that he never sleeps.", "They had their house painted.", "The company is known to be in trouble.", "He hates being told what to do.", "I got my wallet stolen."],
      e: [["Someone is fixing my roof for me.", "I'm having my roof fixed."], ["People say he is very rich.", "He is said to be very rich."], ["A dentist checked my teeth.", "I had my teeth checked."], ["People believe the painting is a copy.", "The painting is believed to be a copy."], ["They expect that prices will rise.", "Prices are expected to rise."], ["You should ask someone to test your eyes.", "You should have your eyes tested."], ["People think that he left the country.", "He is thought to have left the country."]],
      d: ["Your place looks amazing! Did you paint it yourself?", "No, we had it done last month. We're having the kitchen replaced next.", "That must cost a fortune.", "It does. But this street is expected to become very popular.", "Really? I heard the old factory is being turned into a park.", "Yes, it's said to be opening in the spring."],
      q: ["What do you have done regularly by other people?", "What have you had repaired recently?", "Who is said to be the richest person in your country?", "What is expected to change in your city?", "What do you hate being asked?"],
      s: ["You are preparing a wedding: say what you are doing and what you are having done."]
    },
    "g-b2-reporting-verbs": {
      x: ["She asked if I was married.", "He offered to drive us home.", "They suggested going by train.", "I promised not to tell anyone.", "He accused me of lying.", "She apologised for being late.", "They warned us not to swim there.", "He wanted to know where I had been."],
      e: [["\"Where do you live?\" she asked me.", "She asked me where I lived."], ["\"Are you tired?\" he asked.", "He asked if I was tired."], ["\"I'll help you,\" he said. (offer)", "He offered to help me."], ["\"Let's eat out,\" she said. (suggest)", "She suggested eating out."], ["\"Don't touch it!\" he told us. (warn)", "He warned us not to touch it."], ["\"I'm sorry I'm late,\" she said. (apologise)", "She apologised for being late."], ["\"I didn't take it,\" he said. (deny)", "He denied taking it."]],
      d: ["How did the meeting with the landlord go?", "First, he asked us why we hadn't paid the rent.", "What did you tell him?", "I explained that we had, and I offered to show him the receipt.", "Did he apologise?", "Yes, he admitted making a mistake and promised to check next time."],
      q: ["What did someone last ask you to do?", "What has someone advised you not to do?", "What did you last apologise for?", "What did your parents refuse to let you do?", "What questions were you asked at your last interview?"],
      s: ["Report an argument between two people to a third person, without quoting."]
    },
    "g-b2-non-defining": {
      x: ["My phone, which I bought last week, is already broken.", "Mr Nam, whose son is in my class, called me.", "We went to Hoi An, where we met some old friends.", "She didn't reply, which was strange.", "The film, which lasted three hours, was boring.", "My uncle, who lives in Canada, is visiting us.", "He gave me a book, which I haven't read yet."],
      e: [["Join: My sister is a nurse. She lives in Hue.", "My sister, who lives in Hue, is a nurse."], ["Join: He was late. This annoyed me.", "He was late, which annoyed me."], ["Join: Paris is beautiful. I studied there.", "Paris, where I studied, is beautiful."], ["Join: Mrs Lan is my boss. Her office is upstairs.", "Mrs Lan, whose office is upstairs, is my boss."], ["Join: The car was old. It cost a lot.", "The car, which was old, cost a lot."], ["Comment: She passed. (I was happy)", "She passed, which made me happy."], ["Fix it: My father, that is a cook, loves food.", "My father, who is a cook, loves food."]],
      d: ["How was your trip?", "Wonderful! We stayed with my aunt, who has a house by the lake.", "Is that the aunt who paints?", "No, that's my aunt Mai, whose paintings are in our hall. This one is Hoa.", "And the weather?", "It rained all week, which was a pity, but we played cards every night."],
      q: ["Tell me about a family member, adding extra information with \"who\".", "Tell me about your home town with \"which\" or \"where\".", "Say something surprising that happened, and comment with \", which...\".", "Describe your favourite possession with extra details.", "Introduce a famous person with two extra facts."],
      s: ["Give a speech introducing three guests with extra information about each."]
    },
    "g-b2-deduction-past": {
      x: ["You must have been exhausted.", "They might have taken the wrong road.", "She can't have seen us.", "I shouldn't have eaten so much.", "He could have called, at least!", "It must have rained last night. The street is wet.", "We needn't have hurried. The film started late."],
      e: [["I'm sure he forgot.", "He must have forgotten."], ["I'm sure she didn't say that.", "She can't have said that."], ["Maybe they got lost.", "They might have got lost."], ["It was a mistake to tell him.", "I shouldn't have told him."], ["You didn't ask me. That was wrong.", "You should have asked me."], ["The window is broken. (someone / throw a stone)", "Someone must have thrown a stone."], ["It was possible to win, but we didn't.", "We could have won."]],
      d: ["The door's open! Someone must have broken in!", "Wait. You might have forgotten to lock it.", "I can't have! I checked it twice.", "Then your sister could have come home early.", "She can't have, she's in Hue. Oh, hold on. There's a note.", "\"Came to borrow your ladder.\" It must have been your dad!"],
      q: ["Think of a famous mystery. What might have happened?", "What should you have done last week?", "What shouldn't you have bought?", "A friend is an hour late. What could have happened?", "When were your parents angry? How must they have felt?"],
      s: ["Two detectives discuss a robbery: what must, might and can't have happened."]
    },
    "g-b2-future-perfect": {
      x: ["Don't call at eight. We'll be having dinner.", "I'll have finished by noon.", "Will you be using the car tonight?", "They won't have arrived yet.", "In June, we'll have been married for ten years.", "She'll be working when you get there.", "How much will you have saved by the end of the year?"],
      e: [["At ten tomorrow, I ___ (sit) in an exam.", "At ten tomorrow, I'll be sitting in an exam."], ["By Friday, she ___ (finish) the report.", "By Friday, she will have finished the report."], ["This time next week, we ___ (lie) on a beach.", "This time next week, we'll be lying on a beach."], ["By 2030, they ___ (build) the metro.", "By 2030, they will have built the metro."], ["Polite question about plans: use the printer.", "Will you be using the printer?"], ["Next month I ___ (work) here for five years.", "Next month I'll have been working here for five years."], ["Make it negative: He will have left by six.", "He won't have left by six."]],
      d: ["Can I call you at seven tomorrow?", "I'll be driving home then. How about nine?", "Will you have finished dinner by nine?", "Yes, and the kids will have gone to bed.", "Great. This time tomorrow, we'll be planning our holiday!", "And by next month, I'll have forgotten what work is!"],
      q: ["What will you be doing this time tomorrow?", "What will you have done by the end of today?", "Where will you be living in ten years?", "What will you have achieved by the age of sixty?", "How will people be travelling in 2050?"],
      s: ["Describe your life in ten years: what you'll be doing and what you'll have done."]
    },
    "g-b2-contrast": {
      x: ["In spite of the rain, the match went on.", "Even though he's rich, he lives simply.", "However, not everyone agrees.", "While some people love cities, others hate them.", "Despite the fact that she was ill, she came.", "He's strict, but he's fair.", "I like the design. The price, on the other hand, is too high."],
      e: [["Join with \"although\": It was cold. We swam.", "Although it was cold, we swam."], ["Use \"despite\": Although he was ill, he worked.", "Despite being ill, he worked."], ["Use \"in spite of\": It rained. We enjoyed the trip.", "In spite of the rain, we enjoyed the trip."], ["Use \"whereas\": I'm tall. My brother is short.", "I'm tall, whereas my brother is short."], ["Use \"however\": It's expensive. It's worth it.", "It's expensive. However, it's worth it."], ["Use \"even though\": She's young. She's very experienced.", "Even though she's young, she's very experienced."], ["Fix it: Despite it was late, he called.", "Although it was late, he called."]],
      d: ["Did you enjoy the restaurant?", "The food was great. However, the service was terribly slow.", "Even though it was half empty?", "Exactly! And despite waiting an hour, nobody apologised.", "That's odd. My sister loved it, whereas my brother said the same as you.", "Well, in spite of everything, I'd go back for the dessert."],
      q: ["Describe something you like despite its faults.", "Compare yourself with a brother, sister or friend, using \"whereas\".", "What did you do even though you were scared?", "Give an opinion with \"on the other hand\".", "What do people think is easy, although it isn't?"],
      s: ["Review a hotel fairly, with both good and bad points."]
    },
    "g-b2-participle-clauses": {
      x: ["Not knowing what to say, I kept quiet.", "Having lost his key, he slept in the car.", "Walking home, I saw an accident.", "Seen from above, the city looks tiny.", "The man sitting by the window is my boss.", "Asked about his age, he laughed.", "Having never flown before, she was terrified."],
      e: [["Because I felt ill, I went home.", "Feeling ill, I went home."], ["After he had eaten, he fell asleep.", "Having eaten, he fell asleep."], ["The house was built in 1900. It needs repairs.", "Built in 1900, the house needs repairs."], ["I didn't know the way, so I asked a man.", "Not knowing the way, I asked a man."], ["The girl who is wearing a hat is Lan.", "The girl wearing a hat is Lan."], ["While I was cleaning the room, I found a ring.", "Cleaning the room, I found a ring."], ["Fix it: Walking home, the rain started.", "Walking home, I got caught in the rain."]],
      d: ["How did you two meet?", "Waiting for a delayed train, we started talking.", "How romantic! And then?", "Having talked for three hours, we missed the train completely!", "What did you do?", "Not wanting to say goodbye, we went for dinner instead."],
      q: ["Start a story: \"Walking home one night, I...\".", "Say what you did, \"having finished\" something.", "Describe the people around you with -ing phrases.", "Describe an old place starting with \"Built in...\".", "Say something you did, \"not knowing\" an important fact."],
      s: ["Tell a short adventure story using at least four participle clauses."]
    },
    "g-b2-unreal-past": {
      x: ["It's high time you got a job.", "I'd rather we stayed at home.", "She looks as if she had seen a ghost.", "Suppose you lost your phone. What would you do?", "I'd rather not say.", "It's about time they repaired this road.", "He treats me as though I were a child."],
      e: [["You should go to bed now. (It's time)", "It's time you went to bed."], ["Please don't tell him. (I'd rather)", "I'd rather you didn't tell him."], ["He isn't the boss, but he acts like it.", "He acts as if he were the boss."], ["We should leave. (It's high time)", "It's high time we left."], ["I prefer to walk. (I'd rather)", "I'd rather walk."], ["Imagine you won a prize. (Suppose)", "Suppose you won a prize, what would you do?"], ["Fix it: It's time we go.", "It's time we went."]],
      d: ["It's time we did something about this kitchen.", "I'd rather we waited until the summer.", "You always say that! You talk as if we had all the time in the world.", "Suppose we painted it ourselves? It would be cheaper.", "I'd rather you didn't paint anything. Remember the bathroom?", "Fair enough. It's high time I admitted I'm terrible at it!"],
      q: ["What is it high time you did?", "What would you rather your neighbours didn't do?", "Who talks as if they knew everything?", "Would you rather live by the sea or in the mountains?", "Suppose you could be invisible for a day: what would you do?"],
      s: ["Two flatmates negotiate changes at home with \"I'd rather\" and \"It's time\"."]
    },
    "g-c1-inversion": {
      x: ["Rarely do we see such talent.", "No sooner had I sat down than the phone rang.", "Only later did I realise my mistake.", "Under no circumstances should you open this door.", "Not until midnight did they arrive.", "Seldom has a film moved me so much.", "At no point did he apologise."],
      e: [["I have never been so angry. (Never)", "Never have I been so angry."], ["He didn't say a word. (Not a word)", "Not a word did he say."], ["She sings and she also dances. (Not only)", "Not only does she sing, but she also dances."], ["I had just arrived when it started. (Hardly)", "Hardly had I arrived when it started."], ["I understood only then. (Only then)", "Only then did I understand."], ["You must not sign this under any circumstances.", "Under no circumstances must you sign this."], ["We rarely see him. (Rarely)", "Rarely do we see him."]],
      d: ["How was the opening night?", "Never have I been so nervous in my life!", "Did it go well?", "Not only did I forget my lines, but I also fell off the stage.", "Oh no! What did the audience do?", "They cheered! Only afterwards did I find out they thought it was part of the show."],
      q: ["Describe the most amazing thing you've seen, starting with \"Never have I...\".", "What did you realise only later?", "Describe someone's talents with \"Not only...\".", "What rule would you state with \"Under no circumstances\"?", "Tell me about a day when no sooner had you got home than something happened."],
      s: ["Give a dramatic award speech with at least four inversions."]
    },
    "g-c1-cleft": {
      x: ["It was in Paris that they met.", "What annoys me is his attitude.", "It wasn't until Friday that I heard the news.", "All I want is some peace and quiet.", "What happened was that the car broke down.", "The thing I love most is the food.", "It's the noise that I can't stand."],
      e: [["I need a break. (What)", "What I need is a break."], ["Lan broke it. (It was)", "It was Lan who broke it."], ["We met in 2010. (It was)", "It was in 2010 that we met."], ["I only want the truth. (All)", "All I want is the truth."], ["His voice annoys me. (What)", "What annoys me is his voice."], ["He left because he was bored. (The reason)", "The reason he left was that he was bored."], ["I admire her courage. (What)", "What I admire is her courage."]],
      d: ["Did you complain about the food?", "No, it was the service that I complained about.", "What did the manager say?", "What surprised me was that he agreed with me!", "So did they give you a refund?", "No. All they offered was a free coffee."],
      q: ["What do you most need right now?", "What annoys you about public transport?", "Who was it that taught you the most?", "What is the one thing you'd change about your life?", "When was it that you first felt like an adult?"],
      s: ["Correct someone who keeps getting the facts about your story wrong."]
    },
    "g-c1-adv-conditionals": {
      x: ["Were I in your position, I'd refuse.", "Provided that you pay on time, there's no problem.", "Take a coat in case it gets cold.", "Had it not been for her, we'd have lost.", "You can borrow it as long as you return it.", "Supposing they say no, what then?", "Without your help, I would have given up.", "Otherwise, we'll have to cancel."],
      e: [["If you should see him, tell him. (Should)", "Should you see him, tell him."], ["If I had known, I'd have come. (Had)", "Had I known, I'd have come."], ["If I were you, I'd wait. (Were)", "Were I you, I'd wait."], ["Only if you promise can you go. (provided)", "You can go provided that you promise."], ["If it hadn't been for the rain, we'd have won. (But for)", "But for the rain, we'd have won."], ["It might rain, so take this. (in case)", "Take this in case it rains."], ["If you don't hurry, we'll be late. (Otherwise)", "Hurry. Otherwise, we'll be late."]],
      d: ["We'd be happy to sign, provided that delivery takes two weeks.", "Should there be any delay, we'd let you know at once.", "And supposing the goods arrive damaged?", "In that case, we'd replace them, as long as you report it within three days.", "Had your last supplier offered that, we wouldn't be here.", "Then let's sign, in case you change your mind!"],
      q: ["On what conditions would you move abroad?", "What would you do were you the head of your company?", "Had you not met a certain person, how would your life be different?", "What do you always carry in case something happens?", "But for what or whom would you not be where you are today?"],
      s: ["Negotiate the rules for lending your car to a friend."]
    },
    "g-c1-subjunctive": {
      x: ["I suggest that she see a lawyer.", "It's vital that he be informed.", "The committee proposed that the rule be changed.", "If need be, we can postpone it.", "They demanded that he resign.", "Come what may, I'll be there.", "It's important that everyone arrive on time."],
      e: [["The doctor said he should rest. (recommend)", "The doctor recommended that he rest."], ["She must be told. (It is essential)", "It is essential that she be told."], ["They said he had to leave. (demand)", "They demanded that he leave."], ["You should not go alone. (I suggest)", "I suggest that you not go alone."], ["We must keep it secret. (It is vital)", "It is vital that it be kept secret."], ["Everyone should sign. (The boss insisted)", "The boss insisted that everyone sign."], ["Fix it: I suggest that he goes.", "I suggest that he go."]],
      d: ["The council has proposed that the park be closed at night.", "On what grounds?", "Residents demanded that something be done about the noise.", "I'd suggest that lights be installed instead.", "It's essential that every view be heard before a decision is made.", "Agreed. I'll recommend that the vote be postponed."],
      q: ["What would you recommend that a new student do?", "What is essential that every child learn?", "What rule would you propose be changed at work?", "What has someone insisted that you do?", "What do you suggest I do to improve this lesson?"],
      s: ["Hold a formal committee meeting and make three proposals."]
    },
    "g-c1-ellipsis": {
      x: ["I've never been there, but my wife has.", "Is he coming? – I doubt it. / I think so.", "I'll go if you do.", "She didn't call, nor did she write.", "Want some tea?", "He said he'd help, but he didn't.", "Take whichever one you want.", "I'd love to, but I can't."],
      e: [["Shorten: She can drive, and I can drive too.", "She can drive, and so can I."], ["Shorten: I don't like it, and he doesn't like it.", "I don't like it, and neither does he."], ["Shorten: Is it true? I'm afraid it is true.", "I'm afraid so."], ["Shorten: He wanted to go, but he couldn't go.", "He wanted to go, but he couldn't."], ["Avoid repetition: This cup is dirty. Give me a clean cup.", "Give me a clean one."], ["Shorten: Will they win? I hope they won't win.", "I hope not."], ["Make it casual: Have you seen Tom?", "Seen Tom?"]],
      d: ["Coming to the party?", "I'd like to, but I can't.", "Neither can Ben. Is he still ill?", "I'm afraid so. His sister's better, though.", "Has she gone back to work?", "Not yet, but she will on Monday. Got time for a coffee?"],
      q: ["Do you think it'll rain tomorrow?", "I love travelling. And you?", "I can't sing. Can you?", "Did you do everything you planned to do this week?", "Would you like to change jobs? Give a short answer, then a reason."],
      s: ["Have a fast, casual chat with a close friend using the shortest natural answers."]
    },
    "g-c1-nominalisation": {
      x: ["Her refusal surprised everyone.", "The decision to close the school was unpopular.", "There is growing concern about water quality.", "His failure to respond made matters worse.", "The discovery changed medicine.", "We need a clear explanation of the rules.", "The analysis revealed a number of problems."],
      e: [["Prices rose sharply.", "There was a sharp rise in prices."], ["He decided to leave. It shocked us.", "His decision to leave shocked us."], ["The team investigated the accident.", "The team carried out an investigation into the accident."], ["They didn't agree, so it was delayed.", "Their failure to agree caused a delay."], ["People are more aware of the issue.", "There is greater awareness of the issue."], ["We compared the two systems.", "We made a comparison of the two systems."], ["The city grew fast. It caused problems.", "The rapid growth of the city caused problems."]],
      d: ["Could you summarise the report?", "Certainly. The main finding is a steady decline in sales.", "What's the explanation?", "The introduction of online shopping, combined with a lack of investment.", "And the recommendation?", "The development of a new website and a reduction in store costs."],
      q: ["What changes have there been in your industry?", "What is the main cause of traffic in your city?", "What was your best decision, and what were its effects?", "What is the importance of exercise?", "What is the solution to a problem in your area?"],
      s: ["Turn an informal story about your office into a short formal report."]
    },
    "g-c1-hedging": {
      x: ["It's likely to be more complicated than that.", "There appears to be some confusion.", "To some extent, I agree.", "I'm inclined to think he's right.", "Prices tend to rise in summer.", "This may be partly due to the weather.", "As far as I can tell, nothing has changed.", "It's not entirely clear why."],
      e: [["Soften: He is wrong.", "He may be mistaken."], ["Soften: Teenagers sleep badly.", "Teenagers tend to sleep badly."], ["Soften: This causes stress.", "This may contribute to stress."], ["Soften: The plan failed.", "The plan appears to have failed."], ["Soften: It's the best film ever.", "It's arguably the best film ever."], ["Soften: Your report is bad.", "Your report could perhaps be improved."], ["Soften: Everyone agrees.", "Most people seem to agree."]],
      d: ["So the new policy is a failure?", "I wouldn't go that far. It seems to have had mixed results.", "But the numbers are down.", "They are, though that may be partly due to the season.", "Would you recommend stopping it?", "I'd be inclined to give it another three months, to be on the safe side."],
      q: ["Do phones make people unhappy? Answer carefully.", "Why do some people succeed more than others?", "Is your country's food the best in the world?", "How will AI change your job?", "What do young people tend to believe today?"],
      s: ["Give careful feedback to a senior colleague on a weak presentation."]
    },
    "g-c1-emphasis": {
      x: ["I do like it, honestly!", "He did warn you.", "Do come in!", "This one I really love.", "Hard though it was, we finished.", "On the wall hung an old clock.", "Rude he may be, but he's honest.", "We do have a problem here."],
      e: [["Emphasise: I like your idea.", "I do like your idea."], ["Emphasise: She called you.", "She did call you."], ["Emphasise: He works hard.", "He does work hard."], ["Front it: I can't eat seafood.", "Seafood I can't eat."], ["Use \"though\": Although he was tired, he drove.", "Tired though he was, he drove."], ["Front the place: A dog sat in the corner.", "In the corner sat a dog."], ["Emphasise the invitation: Sit down.", "Do sit down."]],
      d: ["You never listen to me!", "I do listen! I just don't always agree.", "Well, you didn't call the plumber.", "I did call him! He's coming at four.", "Oh. I do apologise, then.", "Strange as it sounds, I enjoy proving you wrong."],
      q: ["People think you don't... but you do! What is it?", "What did you do, although someone says you didn't?", "What do you love? Start with the object: \"Coffee I...\"", "What did you manage, hard though it was?", "What do you really do well?"],
      s: ["Defend yourself against a list of false accusations from a flatmate."]
    },
    "g-c2-modal-nuance": {
      x: ["You might have told me!", "He will leave his socks everywhere.", "She would say that, wouldn't she?", "You may as well go home.", "I dare say you're right.", "It was to be their last meeting.", "You can't be too careful.", "He could at least have apologised."],
      e: [["It wasn't necessary to cook, but you did.", "You needn't have cooked."], ["It's certain that he'll win.", "He's bound to win."], ["It's quite possible that she knows.", "She may well know."], ["I'm annoyed that you didn't tell me.", "You might have told me!"], ["He insists on singing in the shower. It's annoying.", "He will sing in the shower."], ["There's no reason not to wait.", "We may as well wait."], ["It's typical of him to forget.", "He would forget!"]],
      d: ["You needn't have cooked, you know. We could have ordered in.", "You might have said so before I spent three hours on it!", "I dare say it was worth it. It smells divine.", "Flattery will get you nowhere. Tom's bound to be late, by the way.", "He would be. He will insist on taking the bus.", "Well, we may as well start without him."],
      q: ["What does someone you know \"will\" keep doing, to your annoyance?", "What needn't you have worried about?", "What is bound to happen this year?", "What might a friend have told you earlier?", "What may well change in your life soon?"],
      s: ["A gently sarcastic conversation between two old friends about a dinner party."]
    },
    "g-c2-literary-inversion": {
      x: ["Such was his anger that nobody dared to speak.", "Nowhere was the change more visible than in the villages.", "Gone are the days when letters took weeks.", "On no account must this be repeated.", "Here lies the difficulty.", "So absurd did it sound that we laughed.", "Not for one moment did I doubt her."],
      e: [["He didn't know he was being watched. (Little)", "Little did he know he was being watched."], ["The storm was so violent that trees fell. (So violent)", "So violent was the storm that trees fell."], ["Her shock was so great that she fainted. (Such)", "Such was her shock that she fainted."], ["You must not reveal this on any account. (On no account)", "On no account must you reveal this."], ["The days of cheap travel are gone. (Gone)", "Gone are the days of cheap travel."], ["I didn't doubt him for a second. (Not for a second)", "Not for a second did I doubt him."], ["You won't find better food anywhere. (Nowhere)", "Nowhere will you find better food."]],
      d: ["How does your novel begin?", "\"Little did Mai suspect that the letter would destroy her family.\"", "Gripping! And then?", "\"So faint was the handwriting that she had to hold it to the candle.\"", "I love it. Is there a villain?", "Of course. \"Nowhere in the village was a man more feared.\""],
      q: ["Begin a story with \"Little did I know...\".", "Describe extreme weather with \"So ... was the...\".", "What days are gone for ever?", "What should on no account be forgotten about your country's history?", "Describe a powerful emotion with \"Such was...\"."],
      s: ["Narrate the opening of a mystery novel together, taking turns."]
    },
    "g-c2-discourse": {
      x: ["By the same token, we should reward success.", "Be that as it may, the decision stands.", "The law was changed, thereby closing the gap.", "Insofar as it is possible, we will help.", "He is, as it were, the father of the project.", "Granted, it's expensive. It is, nonetheless, necessary.", "To put it bluntly, we failed."],
      e: [["Join with \"albeit\": It was a victory. It was a small one.", "It was a victory, albeit a small one."], ["Use \"notwithstanding\": Despite the cost, we agreed.", "Notwithstanding the cost, we agreed."], ["Use \"thereby\": They cut staff. This saved money.", "They cut staff, thereby saving money."], ["Use \"insofar as\": It's useful to the extent that it saves time.", "It's useful insofar as it saves time."], ["Concede: That may be true, but I disagree.", "Be that as it may, I disagree."], ["Use \"hence\": It was fragile, so we packed it with care.", "It was fragile, hence the careful packing."], ["Use \"that said\": It's a good plan. It has risks.", "It's a good plan. That said, it has risks."]],
      d: ["The reform has been a success, albeit a modest one.", "Granted. That said, rural schools have seen little benefit.", "Notwithstanding that, attendance has risen nationwide.", "Be that as it may, averages conceal inequality.", "Then we should target funding, thereby reaching those most in need.", "Insofar as the budget allows, I'd support that."],
      q: ["Give a balanced view of social media.", "What has progressed, albeit slowly, in your country?", "What do you support, notwithstanding its cost?", "Make a concession, then defend your opinion.", "In what respects is experience better than education?"],
      s: ["A formal panel discussion on whether university should be free."]
    },
    "g-c2-noun-phrases": {
      x: ["He gave a thought-provoking speech.", "It's a ten-minute walk.", "She's a highly respected heart surgeon.", "We need a user-friendly, low-cost design.", "The recently appointed director resigned.", "It was a once-in-a-lifetime opportunity.", "They live in a run-down, three-storey building."],
      e: [["A break that lasts ten minutes.", "A ten-minute break."], ["A film that wins awards.", "An award-winning film."], ["A girl who is six years old.", "A six-year-old girl."], ["A device that saves energy.", "An energy-saving device."], ["A report that was published recently.", "A recently published report."], ["A story that breaks your heart.", "A heart-breaking story."], ["A project that the government funds.", "A government-funded project."], ["Fix it: a three-hours meeting.", "A three-hour meeting."]],
      d: ["What did you think of the exhibition?", "A beautifully curated, thought-provoking collection.", "High praise! Any criticism?", "The poorly lit entrance hall and a two-hour queue.", "Worth the ticket price?", "For a once-in-a-decade show of long-lost paintings, absolutely."],
      q: ["Describe your home in one rich noun phrase.", "Describe your boss or teacher with two compound adjectives.", "What time-saving device do you value most?", "Describe a life-changing experience.", "What is a little-known fact about your town?"],
      s: ["Write and read aloud a glamorous property advert for a very ordinary flat."]
    },
    "g-c2-aspect-stance": {
      x: ["Were you wanting to pay now?", "I had hoped to finish by noon.", "She was to become the first female president.", "I was thinking we might meet on Friday.", "He was about to speak when the door opened.", "I had been meaning to call you.", "We were to have met at six, but he never came."],
      e: [["Soften: Can you help me?", "I was wondering if you could help me."], ["Soften: I want to ask a favour.", "I was hoping to ask you a favour."], ["A plan that failed: I / call / but I forgot.", "I was going to call, but I forgot."], ["Future seen from the past: He later became famous.", "He was to become famous."], ["Cancelled plan: They planned to marry in May, but the war began.", "They were to have married in May, but the war began."], ["Soften: What do you want?", "What were you looking for?"], ["Interrupted: I nearly left, then she called.", "I was about to leave when she called."]],
      d: ["Hello, were you looking for anything in particular?", "Yes, I was wondering whether you had this in blue.", "I'm afraid we sold the last one. We were going to order more.", "Oh, that's a shame. I was hoping to wear it on Saturday.", "I was thinking, we might have one in our other shop.", "Would you? I'd been meaning to go there anyway."],
      q: ["Ask me for a big favour as delicately as you can.", "What were you going to do last week but didn't?", "What had you been meaning to do for ages?", "Tell a story: what was to change someone's life?", "What were you about to do when something interrupted you?"],
      s: ["Ask your landlord, very tactfully, to lower the rent."]
    },
    "g-c2-comparison": {
      x: ["The sooner we start, the better.", "It's not so much a job as a way of life.", "She's every bit as talented as her sister.", "He's more lucky than clever.", "The noise got louder and louder.", "It's by far the most ambitious plan yet.", "I'd just as soon stay at home.", "Prices are twice as high as they were."],
      e: [["If you read more, you know more.", "The more you read, the more you know."], ["It isn't nearly as cold as last year. (nowhere near)", "It's nowhere near as cold as last year."], ["He's lazy rather than stupid.", "He's more lazy than stupid."], ["It's a hobby rather than a sport. (not so much)", "It's not so much a sport as a hobby."], ["Mai is just as fast as Lan. (every bit)", "Mai is every bit as fast as Lan."], ["It cost 100. Now it costs 200. (twice)", "It costs twice as much as it did."], ["If we wait longer, it gets harder.", "The longer we wait, the harder it gets."]],
      d: ["Is the new office any better?", "It's infinitely better, albeit twice as far.", "So you're no happier than before?", "On the contrary! The longer the ride, the more I read.", "And your new boss?", "Not so much a boss as a mentor. She's every bit as good as they said."],
      q: ["What gets better the more you do it?", "What is nowhere near as good as people say?", "Compare your life now with five years ago.", "Complete: \"The older I get, the...\".", "What is, for you, not so much a duty as a pleasure?"],
      s: ["Compare three job offers precisely and persuade a friend which is best."]
    }
  };

  window.TEACHER_CONTENT = { topics: TOPICS, grammar: GRAMMAR };
})();
