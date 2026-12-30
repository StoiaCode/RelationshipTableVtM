/**
 * Everyday English words that also turn up in names ("Way", "Red", "Rose"). The censor (see lib/censor) hides
 * these only where they look like a name. If a name keeps blacking out an ordinary word, add the word here.
 */
export const EVERYDAY_WORDS = new Set(
  `
  able about above across act action after again against age ago ahead air alive all alley almost alone along
  already also always among angel angels anger animal another answer any anyone anything apart apple april area arm
  army around arrow art ash ashes ask asleep august autumn awake away axe baby back bad bag baker ball band bank bar
  bare bark base bat bath battle bay beach bean bear beast beat beautiful beauty because become bed bee been beer
  before began begin behind being believe bell below belt bend beneath berry beside best better between beyond big
  bill bird birds birth bit bitch bite bitter black blade blame blank blaze bless blessed blessing blind bliss block
  blood bloody bloom blow blue board boat body bold bolt bone bones book boot border born boss both bottle bottom
  bow bowl box boy boys brain branch brand brave bread break breath breeze brick bride bridge bright bring broken
  brook brooks brother brothers brown brush build bull burn bush business busy but butcher butler butter buy call
  calls calm came camp can candle candy captain car card care careful carpenter carter case cash cast castle cat
  catch cats cause cave center certain chain chair chance change charge charity charm chase cheap cheer cherry chief
  child children choice choose church circle city class clay clean clear clever cliff climb clock close cloud clouds
  clover club coal coast coat code coffee cold cole color colour come comes common cook cool copper corner cost
  could count country couple courage course court cover cow cowboy crane crazy creed crew crime cross crow crowd
  crown cruel cry crystal cup cure curse cut dagger daisy damn dance dancer danger dare dark darkness date daughter
  dawn day days dead deal dean dear death debt december decent deep deer demon den desert desire destiny devil
  diamond did die different dig dirt dirty do doctor does dog dogs doing doll don done door doubt dove down dragon
  draw dream dreams dress drew drink drive drop drunk dry duck due duke during dusk dust dusty duty dying each eagle
  earl early earth east easy eat echo edge eight either elder else ember empty end enemy engine enough even evening
  ever every everyone everything evil exact example except eye eyes face faces fact fair fairy faith fall falls
  false fame family fancy far farm fast fat fate father favor favour fear feast feather february feed feel felt
  fence fern few field fields fierce fight fill final find fine finger fire first fish fisher fist five flame flash
  flat flesh flint flood floor flower flowers fly fog folk follow food fool foot force ford forest forever forge
  forget form fort fortune forward foster found four fox frank free freedom fresh friday friend friends frost full
  fun funny fury future gain game garden gate gates gave gem general gentle ghost giant gift ginger girl girls give
  given glad glass glory go goat god gods going gold golden gone good got grace grand grant grass grave graves gray
  great green grew grey grief grim ground group grow guard guess guest guide gun guy guys had hail hair half hall
  hammer hand hands hang happy harbor harbour hard harm harmony hart has hat hate have haven having hawk hazel he
  head heal hear heart heat heath heaven heavy hedge heir hell help hence her herb here hero hers herself hidden
  hide high hill hills him himself his history hit hold hole holiday hollow holly holy home honest honey honor
  honour hood hook hope horn horse hot hound hour house how however human hundred hungry hunt hunter hurt husband
  ice idea idiot ill important inside instead into iron island issue its itself ivory ivy jack jade january jet
  jewel job join joke joker journey joy judge july june junior just justice keen keep keeper kept key kick kid kids
  kill killer kind king kings kiss knew knife knight knights know known lace ladies lady lake lamb lance land lane
  lark last late later laugh laurel law lawyer lead leader leaf learn least leather leave led left leg less lesson
  let letter level liar lie life light lightning like lily line lion list little live lives living lock locke london
  lonely long look lord lords lose loss lost lot loud love lover low loyal loyalty luck lucky lust lying mad made
  magic maid main major make maker makes making man mane many maple marble march mark market marry marsh mask mason
  mass master match mate matter may maybe mayor me meadow mean means meat meet member memory men mention mercy merry
  mess met metal middle midnight might mild mile miles milk mill miller mind mine minor mint minute mirror miss mist
  mister mistress moment monday money monk monster month moon moor more morning mortal moss most moth mother
  mountain mouse mouth move much mud murder music must myself mystery nail name names narrow nature near neat neck
  need needs never new news next nice night nights nine no noble nobody noise none noon nor normal north nothing
  notice november now number nurse oak oath ocean october odd off offer office officer often oil old olive once one
  ones only opal open or orange orchid order other others our out outside over own owner page pages paid pain paint
  pair pale palm panther paper parent park parker parson part party pass past path patience pay payne peace peach
  pearl penny people pepper perfect person petal piece pierce pig pike pilgrim pine pink pit place plague plan plant
  play player please pleasure plenty plus point poison police pool poor pope poppy porter possible pot power powers
  pray present pretty price pride priest prince princess prize problem proof proper proud public pull pure purple
  push put quarter queen question quick quiet quite rabbit race rage rain rainbow raise ran rare rat rather rave
  raven ravens reach read ready real really reason red reed reign remember respect rest return revenge rich ride
  rider right ring rise river rivers road roads robin rock rogue roman roof room root rope rose roses rot rough
  round row royal ruby rude ruin rule ruler run rush rust ruthless sad saddle safe sage said sail saint sale salt
  same sand sands sane sapphire sat savage save savior saw say says scar scarlet school sea seal season second
  secret secrets see seem seems seen self send sense september serpent servant serve service set seven several shade
  shadow shadows shame shape share sharp she shell shepherd shield shift shine ship shit shoe shop shore short shot
  should shout show shut sick side sight sign silence silent silk silver simple sin since sing singer single sir
  sister sisters sit six size skin skull sky slave sleep slow small smart smile smith smoke smooth snake snow so
  soft sold soldier some someone something sometimes son song soon sorrow sorry sort soul souls sound south space
  spade spark sparrow speak special spider spirit spring square squire stab staff stage stand standing star stark
  stars start state stay steel step stern still stock stone stones stood stop storm story strange stranger street
  strike strong stuff stupid such sudden sugar summer sun sunday sunny sunshine sure surprise swan swear sweet swift
  sword table tail tailor take taken takes taking talk tall tame task taste taylor teacher tear tears teeth tell
  temple ten tender than thank thanks that their them themselves then there these they thick thief thin thing things
  think third thirst this thorn thorne those though thought three through throw thunder thursday tide tie tiger time
  times tin tiny tired to today together told tomb tomorrow tongue tonight too took tooth top torn total touch tough
  tower town trade traitor travel treasure tree trees trial trick tried trip trouble true trust truth try tuesday
  turn turner twelve twenty twice twin two type ugly uncle under unless until upon us use used useful user usual
  vain vale valley value vampire vast veil velvet vengeance venom very vice victor victory view villain vine violet
  virtue vision voice void wait walk walker wall walls wander want wanted war ward warden warm warrior was wash
  waste watch water waters wave way ways weak weapon wear weaver web wednesday week weird well went were west wet
  what wheel when where which while whisper white who whole whose why wicked wide widow wife wild will willing
  willow win wind window wine wing wings winner winter wisdom wise wish witch with within without wolf wolves woman
  women won wonder wood woods word words work worker world worry worse worst worth would wound wrath wren write
  wrong yard yeah year years yellow yes yesterday yet you young your yours youth zero
  `
    .trim()
    .split(/\s+/),
);
