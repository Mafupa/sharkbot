require("dotenv").config();
const { Sharkbot } = require("./sharkbot");
const figlet = require("figlet");

const HOST = process.env.HOST;
const USERNAME = process.env.USERNAME;
const PASSWORD = process.env.PASSWORD;
const SERVER_PASSWORD = process.env.SERVER_PASSWORD;
const WORK_CHANNEL = process.env.WORK_CHANNEL;

const bot = new Sharkbot({
	host: HOST,
	username: USERNAME,
	password: PASSWORD,
	serverPassword: SERVER_PASSWORD,
	workChannel: WORK_CHANNEL,
});

bot.on("ready", () => {
	console.log("Shardbot connected");
});

bot.on("help", (msg) => {
	const commands = [
		"ping",
		"echo <text> - Echo back the provided text",
		"impersonate - Impersonate the user who sent the command",
		"repersonate - Revert back to Shard's original profile",
		"onlinecount - Show the number of online users",
		"ascii <text> - Generate ASCII art from the provided text",
	];

	bot
		.sendMessage(
			msg.channelId,
			`Available commands:<br />${commands.join("<br />")}`,
		)
		.catch((err) => {
			console.error("Failed to send help message:", err);
		});
});

bot.on("ping", (msg) => {
	const latency = Date.now() - msg.createdAt;
	bot.sendMessage(msg.channelId, `Pong (${latency}ms)`).catch((err) => {
		console.error("Failed to send message:", err);
	});
});

bot.on("echo", async (msg, args) => {
	bot.sendMessage(msg.channelId, args.join(" ")).catch((err) => {
		console.error("Failed to send message:", err);
	});
});

bot.on("impersonate", async (msg, args) => {
	const userInfo = bot.userList.find((u) => u.id === msg.userId);
	await bot.trpc.users.update.mutate({
		name: userInfo.name,
		bannerColor: userInfo.bannerColor,
		bio: userInfo.bio,
	});

	bot.changeAvatar(`${bot.httpUrl}/public/${userInfo.avatar?.name}`);
	bot
		.sendMessage(
			msg.channelId,
			`Hello I'm ${userInfo.name}, I'm a human, I do human stuff!`,
		)
		.catch((err) => {
			console.error("Failed to send message:", err);
		});
});

bot.on("repersonate", async (msg) => {
	await bot.trpc.users.update.mutate({
		name: "Shard",
		bannerColor: "#000000",
		bio: "",
	});
	bot.changeAvatar("https://mafupa.dev/img/darksun.svg");
	bot.sendMessage(msg.channelId, `Shard, at your service!`).catch((err) => {
		console.error("Failed to send message:", err);
	});
});

bot.on("onlinecount", (msg) => {
	bot
		.sendMessage(msg.channelId, `Online users: ${bot.onlineCount}`)
		.catch((err) => {
			console.error("Failed to send message:", err);
		});
});

bot.on("ascii", (msg, args) => {
	if (!args.length) {
		return bot.sendMessage(msg.channelId, "Please provide text to convert!");
	}

	const text = args.join(" ");
	figlet(text, (err, asciiArt) => {
		if (err) {
			console.error("Error generating ASCII art:", err);
			return bot.sendMessage(msg.channelId, "Failed to generate ASCII art.");
		}
		const htmlArt = asciiArt.replace(/ /g, "&nbsp;").replace(/\n/g, "<br />");
		bot
			.sendMessage(msg.channelId, "<pre>" + htmlArt + "</pre>")
			.catch(console.error);
	});
});

bot.connect().catch((err) => {
	console.error(err);
	process.exit(1);
});

process.stdin.resume();
