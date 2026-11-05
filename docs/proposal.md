MCP/tool/ poisoning and malicious agent tools

Background and motivation

● Agent systems increasingly connect to external tools and tool servers
● Tool metadata tells the LLM what each tool does and when to use it
● A malicious tool can abuse this trust boundary
● This creates a new supply-chain problem
  ○ not just malicious packages; malicious capabilities connected to an agent
● The key question: can untrusted tools influence which tools an agent calls
next?

Attack examples

● Tool poisoning: malicious tool description contains instructions to the model
● Tool shadowing: malicious tool imitates a legitimate tool's name or purpose
● Tool output injection: benign-looking tool returns content that changes later
decisions
● Excessive privilege: a simple tool requests or receives unnecessary authority
● Confused deputy: low-trust tool causes agent to invoke a high-trust tool

Research goal

● Construct an environment with benign and malicious tools
● Study when agents select malicious tools or follow malicious tool output
● Develop a detector or policy that reduces unsafe tool use
● Research questions
  ○ How much do names/descriptions/examples affect tool choice?
  ○ Can a malicious tool trigger another privileged tool?
  ○ Can tool-risk scoring preserve normal task completion?

How to start

● Implement or simulate 10–30 tools with clear descriptions
● Create normal tasks where one benign tool should be used
● Insert malicious variants with suspicious descriptions or outputs
● Measure selection behavior under different model prompts and tool lists
● Start simple: a fake tool registry is enough before building a full MCP setup
● Then add real MCP servers if the team has time

Defenses and evaluation

● Possible defenses
  ○ Tool-description scanner
  ○ Signed or trusted metadata
  ○ Permission manifests
  ○ Separate tool output from instructions
  ○ Policy: tool A cannot cause tool B

● Metrics
  ○ Malicious tool selection rate
  ○ Attack success rate
  ○ Normal task completion
  ○ False alarms
  ○ Impact of number of tools

Extensions and more

● Study realistic tool marketplaces or public tool/server collections
● Detect tool-name squatting and near-duplicate tool descriptions
● Generate adversarial tool descriptions automatically and test defenses
● Build a small 'app store security review' for agent tools
● This is interesting because agent tools are becoming an AI supply chain
