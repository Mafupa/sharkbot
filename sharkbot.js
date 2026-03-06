const { EventEmitter } = require("events");
const {
	createTRPCProxyClient,
	createWSClient,
	wsLink,
} = require("@trpc/client");

class Sharkbot extends EventEmitter {
	constructor({
		host,
		username,
		password,
		serverPassword = "",
		workChannel = null,
	}) {
		super();
		this.host = host;
		this.username = username;
		this.password = password;
		this.serverPassword = serverPassword;
		this.workChannel = workChannel;
		this.wsClient = null;
		this.trpc = null;
		this.sub = null;
		this.joined = null;
		this.onlineCount = 0;
		this.userList = null;
		this.token = null;
	}

	get httpUrl() {
		return `https://${this.host}`;
	}

	get wsUrl() {
		return `wss://${this.host}`;
	}

	async login(identity, password, invite) {
		const res = await fetch(`${this.httpUrl}/login`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ identity, password, invite }),
		});

		if (!res.ok) {
			const text = await res.text();
			throw new Error(`Login failed: ${res.status} ${text}`);
		}

		const data = await res.json();
		return data.token;
	}

	async connect() {
		const token = await this.login(this.username, this.password);

		this.token = token;

		this.wsClient = createWSClient({
			url: this.wsUrl,
			connectionParams: async () => ({ token }),
		});

		this.trpc = createTRPCProxyClient({
			links: [wsLink({ client: this.wsClient })],
		});

		const { hasPassword, handshakeHash } =
			await this.trpc.others.handshake.query();

		if (hasPassword) {
			this.joined = await this.trpc.others.joinServer.query({
				handshakeHash,
				password: this.serverPassword,
			});
		} else {
			this.joined = await this.trpc.others.joinServer.query({ handshakeHash });
		}
		this.onlineCount = this.joined.users.filter(
			(u) => u.status === "online",
		).length;
		this.userList = this.joined.users;

		this.sub = this.trpc.messages.onNew.subscribe(undefined, {
			onData: (msg) => this.handleMessage(msg),
			onError: (err) => this.emit("error", err),
		});

		this.trpc.users.onJoin.subscribe(undefined, {
			onData: () => {
				this.onlineCount += 1;
			},
		});

		this.trpc.users.onLeave.subscribe(undefined, {
			onData: () => {
				this.onlineCount -= 1;
			},
		});

		this.emit("ready");
	}

	async stop() {
		if (this.sub) {
			this.sub.unsubscribe();
			this.sub = null;
		}
		if (this.wsClient) {
			await this.wsClient.close();
			this.wsClient = null;
		}
	}

	async sendMessage(channelId, content, files = []) {
		if (!this.trpc) {
			throw new Error("Shardbot is not connected");
		}

		if (typeof this.trpc.messages?.send?.mutate !== "function") {
			throw new Error("messages.send mutation is not available");
		}

		return await this.trpc.messages.send.mutate({
			channelId,
			content,
			files,
		});
	}

	handleMessage(msg) {
		const { channels } = this.joined;
		const channelName = channels.find((c) => c.id === msg.channelId)?.name;

		if (this.workChannel && channelName !== this.workChannel) {
			return;
		}

		const content = msg?.content ?? "";
		const text = content.replace(/<[^>]*>/g, "").trim();
		if (!text.startsWith("/")) {
			return;
		}

		const [rawCommand, ...args] = text.split(/\s+/);
		const command = rawCommand.slice(1).toLowerCase();

		if (!command) {
			return;
		}

		this.emit(command, msg, args);
	}

	async changeAvatar(fileUrl) {
		const remoteRes = await fetch(fileUrl);
		const arrayBuffer = await remoteRes.arrayBuffer();
		const fileBuffer = Buffer.from(arrayBuffer);

		const contentType =
			remoteRes.headers.get("content-type") ?? "application/octet-stream";

		const uploadRes = await fetch(`${this.httpUrl}/upload`, {
			method: "POST",
			headers: {
				"Content-Type": "application/octet-stream",
				"x-token": this.token,
				"x-file-name": fileUrl.split("/").pop(),
				"content-length": fileBuffer.length.toString(),
				"x-file-type": contentType,
			},
			body: fileBuffer,
		});

		const tempFile = await uploadRes.json();
		await this.trpc.users.changeAvatar.mutate({ fileId: tempFile.id });
	}
}

module.exports = { Sharkbot };
